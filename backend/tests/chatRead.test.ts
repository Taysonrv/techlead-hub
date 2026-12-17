import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { prisma } from "../src/database/prisma";
import { chatService } from "../src/services/ChatService";

// Prisma delegates expose dynamic methods without own property descriptors.
function mockQuery(t: TestContext, model: object, method: string, query: () => Promise<unknown>) {
  const original = Reflect.get(model, method);
  const mock = t.mock.fn((_input: unknown) => query());
  Reflect.set(model, method, mock);
  t.after(() => { Reflect.set(model, method, original); });
  return mock;
}

test("leitura usa a mensagem exibida e nunca recua o horário de leitura", async t => {
  const createdAt = new Date("2026-12-16T13:00:00Z");
  mockQuery(t, prisma.chatChannelMember, "findUnique", async () => ({ userId: 7 }));
  const lookup = mockQuery(t, prisma.chatMessage, "findFirst", async () => ({ createdAt }));
  const write = mockQuery(t, prisma.chatChannelMember, "updateMany", async () => ({ count: 0 }));
  const notify = mockQuery(t, prisma.chatChannelMember, "findMany", async () => []);
  await chatService.markRead(7, 12, 30);
  assert.deepEqual(lookup.mock.calls[0].arguments[0], { where: { channelId: 12, deletedAt: null, id: 30 }, orderBy: { id: "desc" }, select: { createdAt: true } });
  assert.deepEqual(write.mock.calls[0].arguments[0], {
    where: {
      channelId: 12, userId: 7, joinedAt: { lt: createdAt },
      OR: [{ lastReadAt: null }, { lastReadAt: { lt: createdAt } }],
    },
    data: { lastReadAt: createdAt },
  });
  assert.equal(notify.mock.callCount(), 0);
});

test("mensagem ausente ou de outro canal não confirma a conversa", async t => {
  mockQuery(t, prisma.chatChannelMember, "findUnique", async () => ({ userId: 7 }));
  mockQuery(t, prisma.chatMessage, "findFirst", async () => null);
  const write = mockQuery(t, prisma.chatChannelMember, "updateMany", async () => ({ count: 0 }));
  await assert.rejects(chatService.markRead(7, 12, 99), { statusCode: 404 });
  assert.equal(write.mock.callCount(), 0);
});

test("busca geral só consulta mensagens disponíveis em conversas do usuário", async t => {
  const lookup = mockQuery(t, prisma.chatMessage, "findMany", async () => []);
  await assert.rejects(chatService.searchMessages(7, undefined, "a"), { statusCode: 400 });
  await chatService.searchMessages(7, undefined, "prazo");
  const args = lookup.mock.calls[0].arguments[0] as { where: Record<string, unknown>; take: number };
  assert.deepEqual(args.where.channel, { archivedAt: null, members: { some: { userId: 7 } } });
  assert.equal(args.where.deletedAt, null);
  assert.equal(args.take, 50);
});

test("silenciar e marcar não lida atingem somente o participante autenticado", async t => {
  const joinedAt = new Date("2026-12-16T12:00Z");
  const createdAt = new Date("2026-12-16T13:00Z");
  mockQuery(t, prisma.chatChannelMember, "findFirst", async () => ({ joinedAt }));
  mockQuery(t, prisma.chatChannelMember, "findMany", async () => []);
  mockQuery(t, prisma.chatMessage, "findFirst", async () => ({ createdAt }));
  const update = mockQuery(t, prisma.chatChannelMember, "updateMany", async () => ({ count: 1 }));
  await chatService.changeInbox(7, 12, "unread");
  assert.deepEqual(update.mock.calls[0].arguments[0], {
    where: { channelId: 12, userId: 7, lastReadAt: { gte: createdAt } },
    data: { lastReadAt: new Date(createdAt.getTime() - 1) },
  });
  await chatService.changeInbox(7, 12, "unmute");
  assert.deepEqual(update.mock.calls[1].arguments[0], { where: { channelId: 12, userId: 7 }, data: { mutedAt: null } });
});

test("não membro não pode alterar a caixa de outra conversa", async t => {
  mockQuery(t, prisma.chatChannelMember, "findFirst", async () => null);
  const update = mockQuery(t, prisma.chatChannelMember, "updateMany", async () => ({ count: 0 }));
  await assert.rejects(chatService.changeInbox(7, 12, "mute"), { statusCode: 404 });
  assert.equal(update.mock.callCount(), 0);
});

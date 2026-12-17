export type ChatSummary = {
  id: number;
  name: string;
  type: string;
  unread: number;
  mutedAt?: string | null;
  latestUnreadId?: number | null;
  latestUnreadAt?: string | null;
  members?: Array<{ user: { id: number; name: string } }>;
  messages?: Array<{ id: number; createdAt: string; author: { id: number; name: string } }>;
};

// One entry per conversation. A sent reply must never become an incoming alert.
export function chatInbox(channels: ChatSummary[], userId: number) {
  const total = channels.reduce((sum, channel) => sum + channel.unread, 0);
  const alerts = channels.flatMap(channel => {
    if (!channel.unread || channel.mutedAt) return [];
    const last = channel.messages?.at(-1);
    const received = last?.author.id !== userId ? last : undefined;
    // Also support servers that only send the last message.
    const messageId = channel.latestUnreadId ?? received?.id;
    const occurredAt = channel.latestUnreadAt ?? received?.createdAt;
    if (!messageId || !occurredAt) return [];
    const peer = channel.type === "DIRECT"
      ? channel.members?.find(member => member.user.id !== userId)?.user.name ?? received?.author.name
      : undefined;
    return [{
      key: `chat-message:${userId}:${channel.id}:${messageId}`,
      kind: "CHAT_MESSAGE" as const,
      title: peer || channel.name || "Chat",
      message: channel.unread === 1 ? "1 mensagem não lida" : `${channel.unread} mensagens não lidas`,
      occurredAt,
      path: `/chat?channel=${channel.id}`,
    }];
  });
  return { userId, total, alerts, mutedPaths: channels.filter(c => c.mutedAt).map(c => "/chat?channel=" + c.id) };
}

export type ChatInbox = ReturnType<typeof chatInbox>;

export function chatAlertPath(key: string, userId: number | null) {
  const match = /^chat-message:([1-9]\d*):([1-9]\d*):[1-9]\d*$/.exec(key);
  return match && Number(match[1]) === userId && Number.isSafeInteger(Number(match[2]))
    ? `/chat?channel=${match[2]}` : null;
}

// Mentions remain in history. While the channel is unread it has just one
// actionable entry, even if the independent notification feed refreshes later.
export function mergeChatInbox<T extends { kind: string; path: string; occurredAt: string }>(
  items: T[], inbox: ChatInbox | null,
) {
  const alerts = inbox?.alerts ?? [];
  const paths = new Set([...alerts.map(alert => alert.path), ...(inbox?.mutedPaths ?? [])]);
  return [
    ...items.filter(item => item.kind !== "CHAT_MENTION" || !paths.has(item.path)),
    ...alerts,
  ].sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt));
}

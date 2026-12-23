import JSZip from "jszip";
import { Prisma } from "@prisma/client";
import { prisma } from "../database/prisma";
import { reject, type Access } from "../domain/Implementation";
import { milestones } from "../domain/ProjectJourney";
import { readPortfolio } from "./ImplementationService";

export const documentLimit = 10 * 1024 * 1024;
const metadata = { id: true, phase: true, title: true, version: true, filename: true, size: true, uploadedBy: true, createdAt: true } as const;
export function requireDocumentAccess(user?: Access) {
  if (!user || (user.role !== "ADMIN" && (!user.permissions?.includes("implementation-lead") ||
    user.permissions.includes("implementation-consultant")))) reject("Documentos restritos à administração e à liderança de Implantação.", 403);
}
export async function documentClient(user: Access, client: unknown) {
  requireDocumentAccess(user);
  if (typeof client !== "string" || !client.trim()) reject("Informe o projeto.");
  const { config } = await readPortfolio();
  if (!config.projects.some(p => !p.productionOnly && p.client === client)) reject("Projeto indisponível.", 404);
  return client;
}

const office = {
  docx: ["word/document.xml", "wordprocessingml.document"],
  xlsx: ["xl/workbook.xml", "spreadsheetml.sheet"],
  pptx: ["ppt/presentation.xml", "presentationml.presentation"],
} as const;

export async function documentMime(filename: string, bytes: Buffer) {
  if (!bytes.length || bytes.length > documentLimit) reject("Envie um arquivo não vazio de até 10 MB.");
  if (!filename || filename.length > 180 || /[\\/\x00-\x1f\x7f]/.test(filename)) reject("Nome de arquivo inválido.");
  const ext = filename.split(".").at(-1)?.toLowerCase();
  if (ext === "pdf" && bytes.subarray(0,5).toString() === "%PDF-" && bytes.subarray(-1024).includes("%%EOF")) return "application/pdf";
  if (ext === "png" && bytes.subarray(0,8).toString("hex") === "89504e470d0a1a0a" && bytes.includes("IEND")) return "image/png";
  if ((ext === "jpg" || ext === "jpeg") && bytes.subarray(0,3).toString("hex") === "ffd8ff" && bytes.subarray(-2).toString("hex") === "ffd9") return "image/jpeg";
  if (ext && Object.hasOwn(office, ext) && bytes.readUInt8(0) === 80) {
    const [part, mime] = office[ext as keyof typeof office];
    // Inspeciona o índice sem descompactar os arquivos enviados pelo usuário.
    const archive = await JSZip.loadAsync(bytes).catch(() => null);
    if (archive?.file("[Content_Types].xml") && archive.file(part) && !archive.file(/vbaProject\.bin$/i).length)
      return "application/vnd.openxmlformats-officedocument." + mime;
  }
  return reject("Arquivo incompatível. Use PDF, DOCX, XLSX, PPTX, JPG ou PNG.");
}

export async function listDocuments(user: Access, project: unknown) {
  const client = await documentClient(user, project);
  return prisma.implementationDocument.findMany({ where: { client }, select: metadata, orderBy: { createdAt: "desc" } });
}

export async function addDocument(user: Access, project: unknown, input: Record<string, unknown>, file?: Express.Multer.File) {
  const client = await documentClient(user, project);
  const { phase, title: label } = input ?? {};
  if (typeof phase !== "string" || !milestones.some(m => m === phase) || typeof label !== "string" ||
      !label.trim() || label.length > 120 || /[\x00-\x1f]/.test(label)) reject("Confira a fase e o título do documento.");
  if (!file) reject("Selecione um arquivo.");
  const title = label.trim().normalize("NFC");
  const utf8 = Buffer.from(file.originalname, "latin1").toString("utf8");
  const filename = (utf8.includes("\ufffd") ? file.originalname : utf8).normalize("NFC");
  const mime = await documentMime(filename, file.buffer);
  try {
    return await prisma.$transaction(async tx => {
      const last = await tx.implementationDocument.findFirst({ where: { client, phase, title }, orderBy: { version: "desc" }, select: { version: true } });
      const created = await tx.implementationDocument.create({
        data: { client, phase, title, filename, mime, version: (last?.version ?? 0) + 1, size: file.buffer.length,
          data: new Uint8Array(file.buffer), uploadedBy: user.userId }, select: metadata,
      });
      await tx.auditLog.create({ data: { userId: user.userId, action: "IMPLEMENTATION_DOCUMENT_UPLOADED",
        entity: "ImplementationDocument", entityId: created.id, metadata: { phase, version: created.version } } });
      return created;
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") reject("Outra versão foi salva. Atualize os documentos e tente novamente.",409);
    throw e;
  }
}

export async function readDocument(user: Access, project: unknown, id: string) {
  const client = await documentClient(user, project);
  const doc = await prisma.implementationDocument.findFirst({ where: { id, client }, select: { data: true, mime: true, filename: true } });
  if (!doc) reject("Documento indisponível neste projeto.", 404);
  await prisma.auditLog.create({ data: { userId: user.userId, action: "IMPLEMENTATION_DOCUMENT_DOWNLOADED", entity: "ImplementationDocument", entityId: id } });
  return doc;
}

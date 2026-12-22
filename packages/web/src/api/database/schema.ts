import { sqliteTable, text, integer, index, primaryKey, uniqueIndex } from "drizzle-orm/sqlite-core";

import { ROLES } from "../shared/constants";
import { SCRIPT_KINDS } from "../shared/script-templates";

export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: ROLES }).notNull().default("comercial"),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  sessionVersion: integer("session_version").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const clientImportBatches = sqliteTable("client_import_batches", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  importedCount: integer("imported_count").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
});

export const clients = sqliteTable(
  "clients",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    nif: text("nif").notNull().default(""),
    phone: text("phone").notNull().default(""),
    email: text("email").notNull().default(""),
    address: text("address").notNull().default(""),
    cpe: text("cpe").notNull().default(""),
    cui: text("cui").notNull().default(""),
    potencia: text("potencia").notNull().default(""),
    escalao: text("escalao").notNull().default(""),
    services: text("services").notNull().default(""),
    consumption: text("consumption").notNull().default(""),
    status: text("status").notNull().default("em_espera"),
    ownerId: integer("owner_id"),
    createdById: integer("created_by_id"),
    importBatchId: text("import_batch_id").references(() => clientImportBatches.id),
    notes: text("notes").notNull().default(""),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [index("clients_owner_idx").on(t.ownerId), index("clients_creator_idx").on(t.createdById), index("clients_import_batch_idx").on(t.importBatchId)],
);

export const events = sqliteTable(
  "events",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    title: text("title").notNull(),
    date: text("date").notNull(),
    time: text("time").notNull().default(""),
    clientId: integer("client_id"),
    ownerId: integer("owner_id").notNull(),
    notes: text("notes").notNull().default(""),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [index("events_owner_idx").on(t.ownerId), index("events_date_idx").on(t.date)],
);

export const reports = sqliteTable(
  "reports",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    clientId: integer("client_id").notNull(),
    authorId: integer("author_id"),
    authorName: text("author_name").notNull(),
    status: text("status").notNull(),
    text: text("text").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [index("reports_client_idx").on(t.clientId), index("reports_author_idx").on(t.authorId)],
);

export const clientPdfs = sqliteTable("client_pdfs", {
  id: text("id").primaryKey(),
  clientId: integer("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
  slot: integer("slot").notNull(),
  name: text("name").notNull(),
  size: integer("size").notNull(),
  objectKey: text("object_key"),
}, (t) => [uniqueIndex("client_pdfs_slot").on(t.clientId, t.slot)]);

export const clientSimulations = sqliteTable("client_simulations", {
  id: text("id").primaryKey(),
  clientId: integer("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
  simulator: text("simulator", { enum: ["res-neg", "medem"] }).notNull(),
  name: text("name").notNull(),
  digest: text("digest").notNull(),
  objectKey: text("object_key").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
}, (t) => [uniqueIndex("client_simulations_digest").on(t.clientId, t.simulator, t.digest), index("client_simulations_history").on(t.clientId, t.createdAt), index("client_simulations_archive").on(t.simulator, t.createdAt, t.id)]);

export const standaloneProposals = sqliteTable("standalone_proposals", {
  id: text("id").primaryKey(),
  ownerId: integer("owner_id").notNull(),
  simulator: text("simulator", { enum: ["res-neg", "medem"] }).notNull(),
  name: text("name").notNull(),
  digest: text("digest").notNull(),
  objectKey: text("object_key").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
}, (t) => [uniqueIndex("standalone_proposals_digest").on(t.ownerId, t.simulator, t.digest), index("standalone_proposals_history").on(t.simulator, t.createdAt, t.id)]);

export const chatMessages = sqliteTable("chat_messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  room: text("room").notNull(),
  senderId: integer("sender_id").notNull(),
  senderName: text("sender_name").notNull(),
  recipientId: integer("recipient_id"),
  body: text("body").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (t) => [index("chat_messages_room_idx").on(t.room, t.id), index("chat_messages_recipient_idx").on(t.recipientId, t.id), index("chat_messages_sender_idx").on(t.senderId)]);

export const chatReads = sqliteTable("chat_reads", {
  userId: integer("user_id").notNull(),
  room: text("room").notNull(),
  lastReadId: integer("last_read_id").notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.room] })]);

export const scriptTemplates = sqliteTable("script_templates", {
  id: text("id").primaryKey().notNull(),
  kind: text("kind", { enum: SCRIPT_KINDS }).notNull(),
  heading: text("heading").notNull(),
  emailTitle: text("email_title"),
  body: text("body").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
}, (t) => [index("script_templates_kind_updated_idx").on(t.kind, t.updatedAt, t.id)]);

export const energyCampaigns = sqliteTable("energy_campaigns", {
  id: text("id").primaryKey(),
  filename: text("filename").notNull(),
  size: integer("size").notNull(),
  objectKey: text("object_key"),
  state: text("state", { enum: ["draft", "published", "archived"] }).notNull().default("draft"),
  ref: text("ref").notNull().default(""),
  review: text("review", { mode: "json" }).$type<import("../shared/campaigns").Review>().notNull(),
  evidence: text("evidence").notNull().default(""),
  revision: integer("revision").notNull().default(0),
  createdAt: text("created_at").notNull(),
  publishedAt: text("published_at"),
});

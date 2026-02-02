import { db } from "../../storage";
import { leadConversations, messages } from "@shared/schema";
import { eq, desc } from "drizzle-orm";

export interface IChatStorage {
  getConversation(id: string): Promise<typeof leadConversations.$inferSelect | undefined>;
  getAllConversations(): Promise<(typeof leadConversations.$inferSelect)[]>;
  createConversation(title: string): Promise<typeof leadConversations.$inferSelect>;
  deleteConversation(id: string): Promise<void>;
  getMessagesByConversation(conversationId: string): Promise<(typeof messages.$inferSelect)[]>;
  createMessage(conversationId: string, role: string, content: string): Promise<typeof messages.$inferSelect>;
}

export const chatStorage: IChatStorage = {
  async getConversation(id: string) {
    const [conversation] = await db.select().from(leadConversations).where(eq(leadConversations.id, id));
    return conversation;
  },

  async getAllConversations() {
    return db.select().from(leadConversations).orderBy(desc(leadConversations.createdAt));
  },

  async createConversation(title: string) {
    const prospectId = `chat_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const [conversation] = await db.insert(leadConversations).values({ 
      prospectId,
      prospectName: title,
      source: "OTHER" as const,
    }).returning();
    return conversation;
  },

  async deleteConversation(id: string) {
    await db.delete(messages).where(eq(messages.conversationId, id));
    await db.delete(leadConversations).where(eq(leadConversations.id, id));
  },

  async getMessagesByConversation(conversationId: string) {
    return db.select().from(messages).where(eq(messages.conversationId, conversationId)).orderBy(messages.createdAt);
  },

  async createMessage(conversationId: string, role: string, content: string) {
    const direction = role === "user" ? "INBOUND" : "OUTBOUND";
    const senderType = role === "user" ? "PROSPECT" : "AI";
    const [message] = await db.insert(messages).values({ 
      conversationId, 
      direction: direction as "INBOUND" | "OUTBOUND",
      content,
      senderType,
    }).returning();
    return message;
  },
};

import type { Variables } from "hono/types";

// Shape of the incoming mutation from the client's local outbox queue
export interface SyncMutation {
  id: string; // The mutation UUID
  action: "CREATE_EXPENSE" | "UPDATE_EXPENSE" | "DELETE_EXPENSE";
  payload: {
    id: string;
    house_id: string;
    payer_id?: string;
    amount?: number;
    description?: string;
    updated_at: number; // Client-side millisecond timestampwhen the edit occurred
    created_at?: number;
  };
}

export interface UserPayload {
    id: string;
    house_id: string;
    name: string;
    email?: string;
    avatar_url?: string;
}

export interface IVariables extends Variables {}

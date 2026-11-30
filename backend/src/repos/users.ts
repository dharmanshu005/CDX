import { getDb } from "../db";
import type { UserRow } from "./types";

export const usersRepo = {
  async findByEmail(email: string): Promise<UserRow | null> {
    const { data, error } = await getDb()
      .from("app_users")
      .select("*")
      .eq("email", email.toLowerCase())
      .maybeSingle();
    if (error) throw error;
    return data as UserRow | null;
  },

  async findById(id: string): Promise<UserRow | null> {
    const { data, error } = await getDb()
      .from("app_users")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    return data as UserRow | null;
  },

  async create(input: {
    email: string;
    passwordHash: string;
    name: string;
  }): Promise<UserRow> {
    const { data, error } = await getDb()
      .from("app_users")
      .insert({
        email: input.email.toLowerCase(),
        password_hash: input.passwordHash,
        name: input.name,
      })
      .select("*")
      .single();
    if (error) throw error;
    return data as UserRow;
  },

  async update(
    id: string,
    patch: Partial<{
      name: string;
      watchlist: string[];
      settings: UserRow["settings"];
    }>
  ): Promise<UserRow> {
    const payload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (patch.name !== undefined) payload.name = patch.name;
    if (patch.watchlist !== undefined) payload.watchlist = patch.watchlist;
    if (patch.settings !== undefined) payload.settings = patch.settings;

    const { data, error } = await getDb()
      .from("app_users")
      .update(payload)
      .eq("id", id)
      .select("*")
      .single();
    if (error) throw error;
    return data as UserRow;
  },
};

export function publicUser(user: UserRow) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    watchlist: user.watchlist,
    settings: user.settings,
  };
}

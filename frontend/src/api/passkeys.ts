import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { clearOfflineData } from "@/lib/pwa";
import { createPasskey, type CreationJson, getPasskey, type RequestJson } from "@/lib/webauthn";
import type { User } from "@/types/api";
import { meKey } from "./auth";
import { api, json } from "./client";

export interface PasskeyInfo {
  id: string;
  name: string;
  created_at: string;
  last_used_at: string | null;
}

const key = ["auth", "passkeys"] as const;

export function usePasskeys() {
  return useQuery({ queryKey: key, queryFn: () => api<PasskeyInfo[]>("/auth/passkeys") });
}

export function useAddPasskey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ password, name }: { password: string; name: string }) => {
      const start = await api<{ key: string; options: CreationJson }>("/auth/passkeys/add/start", {
        method: "POST",
        body: json({ password }),
      });
      const credential = await createPasskey(start.options);
      return api<PasskeyInfo>("/auth/passkeys/add/finish", {
        method: "POST",
        body: json({ key: start.key, credential, name }),
      });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });
}

export function useRemovePasskey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/auth/passkeys/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });
}

export function usePasskeyLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const start = await api<{ key: string; options: RequestJson }>("/auth/passkeys/login/start", {
        method: "POST",
      });
      const credential = await getPasskey(start.options);
      return api<User>("/auth/passkeys/login/finish", {
        method: "POST",
        body: json({ key: start.key, credential }),
      });
    },
    onSuccess: (user) => {
      void clearOfflineData();
      qc.setQueryData(meKey, user);
    },
  });
}

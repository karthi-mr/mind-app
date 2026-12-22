import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { clearOfflineData } from "@/lib/pwa";
import type { Preferences, User } from "@/types/api";
import { api, ApiError, json, refreshSession, toError } from "./client";

export const meKey = ["auth", "me"] as const;

async function fetchMe(): Promise<User | null> {
  try {
    return await api<User>("/auth/me");
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null;
    throw err;
  }
}

export function useMe() {
  return useQuery({ queryKey: meKey, queryFn: fetchMe, staleTime: 5 * 60_000 });
}

export interface LoginInput {
  email: string;
  password: string;
  /** From the authenticator app, or a recovery code, when two-step sign-in is on. */
  code?: string;
}

export interface RegisterInput extends Omit<LoginInput, "code"> {
  display_name: string;
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: LoginInput) =>
      api<User>("/auth/login", { method: "POST", body: json(input) }),
    onSuccess: (user) => {
      void clearOfflineData();
      qc.setQueryData(meKey, user);
    },
  });
}

export function useRegister() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: RegisterInput) =>
      api<User>("/auth/register", { method: "POST", body: json(input) }),
    onSuccess: (user) => qc.setQueryData(meKey, user),
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>("/auth/logout", { method: "POST" }),
    onSettled: () => {
      qc.clear();
      void clearOfflineData();
      qc.setQueryData(meKey, null);
    },
  });
}

export interface ProfileInput {
  display_name?: string;
  email?: string;
  current_password?: string;
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ProfileInput) =>
      api<User>("/auth/me", { method: "PATCH", body: json(input) }),
    onSuccess: (user) => qc.setQueryData(meKey, user),
  });
}

export function updatePreferences(input: Partial<Preferences>): Promise<User> {
  return api<User>("/auth/preferences", { method: "PATCH", body: json(input) });
}

export function useUpdatePreferences() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: updatePreferences,
    onSuccess: (user) => qc.setQueryData(meKey, user),
  });
}

export function useChangePassword() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { current_password: string; new_password: string }) =>
      api<User>("/auth/password", { method: "POST", body: json(input) }),
    onSuccess: (user) => qc.setQueryData(meKey, user),
  });
}

export interface TwoStepStatus {
  enabled_at: string | null;
  recovery_codes_left: number;
}

const twoStepKey = ["auth", "two-step"] as const;

export function useTwoStep() {
  return useQuery({
    queryKey: twoStepKey,
    queryFn: () => api<TwoStepStatus>("/auth/two-step"),
  });
}

/** Starting setup, turning it on or off, and new recovery codes. */
export function useTwoStepActions() {
  const qc = useQueryClient();
  const changed = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: twoStepKey }),
      qc.invalidateQueries({ queryKey: meKey }),
    ]);
  const post = <T>(path: string, input: { password?: string; code?: string }) =>
    api<T>(`/auth/two-step/${path}`, { method: "POST", body: json(input) });
  return {
    // The answers hold secrets: gcTime 0 drops them as soon as the page lets go.
    setup: useMutation({
      gcTime: 0,
      mutationFn: (password: string) => post<{ secret: string; qr: string }>("setup", { password }),
    }),
    enable: useMutation({
      gcTime: 0,
      mutationFn: (code: string) => post<{ recovery_codes: string[] }>("enable", { code }),
      onSuccess: changed,
    }),
    newCodes: useMutation({
      gcTime: 0,
      mutationFn: (input: { password: string; code: string }) =>
        post<{ recovery_codes: string[] }>("recovery-codes", input),
      onSuccess: changed,
    }),
    disable: useMutation({
      mutationFn: (input: { password: string; code: string }) => post<void>("disable", input),
      onSuccess: changed,
    }),
  };
}

/** Ends every session, this one included. */
export function useLogoutEverywhere() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>("/auth/logout-all", { method: "POST" }),
    onSuccess: () => {
      qc.clear();
      void clearOfflineData();
      qc.setQueryData(meKey, null);
    },
  });
}

export function useDeleteAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (password: string) =>
      api<void>("/auth/delete", { method: "POST", body: json({ password }) }),
    onSuccess: () => {
      qc.clear();
      void clearOfflineData();
      qc.setQueryData(meKey, null);
    },
  });
}

/** Downloads every map and upload as one zip. */
export async function downloadEverything(): Promise<Blob> {
  const get = () => fetch("/api/auth/export", { credentials: "include" });
  let res = await get();
  if (res.status === 401 && (await refreshSession())) res = await get();
  if (!res.ok) throw await toError(res);
  return res.blob();
}

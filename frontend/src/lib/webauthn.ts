/** The browser's half of passkeys: turn the server's JSON into what the browser wants, and back. */

export function fromBase64Url(text: string): ArrayBuffer {
  const base64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

export function toBase64Url(buffer: ArrayBuffer): string {
  let binary = "";
  for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Why passkeys can't be used here, or null when they can. */
export function passkeyProblem(host = window.location.hostname): string | null {
  // Browsers tie passkeys to a site name, so an address like 192.168.1.5 can't have any.
  if (/^[\d.]+$/.test(host) || host.includes(":") || host.startsWith("["))
    return "Passkeys need a site name: open MindForge at localhost or through an https address, not by IP address.";
  if (!window.isSecureContext)
    return "Passkeys work only when MindForge is opened at localhost or through https.";
  if (typeof window.PublicKeyCredential === "undefined")
    return "This browser doesn't support passkeys.";
  return null;
}

interface JsonDescriptor {
  id: string;
  type: "public-key";
  transports?: AuthenticatorTransport[];
}

export interface CreationJson {
  challenge: string;
  rp: PublicKeyCredentialRpEntity;
  user: { id: string; name: string; displayName: string };
  pubKeyCredParams: PublicKeyCredentialParameters[];
  timeout?: number;
  excludeCredentials?: JsonDescriptor[];
  authenticatorSelection?: AuthenticatorSelectionCriteria;
  attestation?: AttestationConveyancePreference;
}

export interface RequestJson {
  challenge: string;
  rpId?: string;
  timeout?: number;
  allowCredentials?: JsonDescriptor[];
  userVerification?: UserVerificationRequirement;
}

const descriptor = (c: JsonDescriptor): PublicKeyCredentialDescriptor => ({
  ...c,
  id: fromBase64Url(c.id),
});

export interface CredentialJson {
  id: string;
  rawId: string;
  type: string;
  response: Record<string, unknown>;
  clientExtensionResults: AuthenticationExtensionsClientOutputs;
}

function base(credential: PublicKeyCredential): Omit<CredentialJson, "response"> {
  return {
    id: credential.id,
    rawId: toBase64Url(credential.rawId),
    type: credential.type,
    clientExtensionResults: credential.getClientExtensionResults(),
  };
}

export async function createPasskey(options: CreationJson): Promise<CredentialJson> {
  const credential = (await navigator.credentials.create({
    publicKey: {
      ...options,
      challenge: fromBase64Url(options.challenge),
      user: { ...options.user, id: fromBase64Url(options.user.id) },
      excludeCredentials: options.excludeCredentials?.map(descriptor),
    },
  })) as PublicKeyCredential | null;
  if (!credential) throw new Error("No passkey was made");
  const response = credential.response as AuthenticatorAttestationResponse;
  return {
    ...base(credential),
    response: {
      clientDataJSON: toBase64Url(response.clientDataJSON),
      attestationObject: toBase64Url(response.attestationObject),
      transports: response.getTransports?.() ?? [],
    },
  };
}

export async function getPasskey(options: RequestJson): Promise<CredentialJson> {
  const credential = (await navigator.credentials.get({
    publicKey: {
      ...options,
      challenge: fromBase64Url(options.challenge),
      allowCredentials: options.allowCredentials?.map(descriptor),
    },
  })) as PublicKeyCredential | null;
  if (!credential) throw new Error("No passkey was chosen");
  const response = credential.response as AuthenticatorAssertionResponse;
  return {
    ...base(credential),
    response: {
      clientDataJSON: toBase64Url(response.clientDataJSON),
      authenticatorData: toBase64Url(response.authenticatorData),
      signature: toBase64Url(response.signature),
      userHandle: response.userHandle ? toBase64Url(response.userHandle) : null,
    },
  };
}

/** Plain words for the browser's errors; null when the person just closed the prompt. */
export function passkeyError(err: unknown): string | null {
  if (err instanceof DOMException) {
    if (err.name === "NotAllowedError" || err.name === "AbortError") return null;
    if (err.name === "InvalidStateError") return "This device already has a passkey here.";
    return "The browser couldn't use a passkey.";
  }
  return err instanceof Error ? err.message : "That didn't work. Try again.";
}

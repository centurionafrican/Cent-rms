import { getAllowedPaths, type User } from "@/lib/db"

export const PRINT_ATTACHMENT_SCOPES = {
  guard_offs: { label: "Guard Off Days", path: "/dashboard/guard-offs" },
  leaves: { label: "Leave Requests", path: "/dashboard/leaves" },
} as const

export type PrintAttachmentScope = keyof typeof PRINT_ATTACHMENT_SCOPES

export const MAX_PRINT_ATTACHMENT_BYTES = 10 * 1024 * 1024

export function isPrintAttachmentScope(value: string | null): value is PrintAttachmentScope {
  return value !== null && Object.prototype.hasOwnProperty.call(PRINT_ATTACHMENT_SCOPES, value)
}

export function canUsePrintAttachments(user: Pick<User, "email" | "role">, scope: PrintAttachmentScope): boolean {
  return getAllowedPaths(user).includes(PRINT_ATTACHMENT_SCOPES[scope].path)
}

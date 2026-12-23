import { describe, expect, it } from "vitest";
import { TRPCError } from "@trpc/server";
import { adminProcedure, router } from "./_core/trpc";
import type { TrpcContext } from "./_core/context";

function makeContext(role: "user" | "admin" | null): TrpcContext {
  const now = new Date();
  return {
    user: role ? {
      id: 7,
      openId: "test-identity",
      email: "test@example.invalid",
      name: "Test account",
      loginMethod: "test",
      role,
      createdAt: now,
      updatedAt: now,
      lastSignedIn: now,
    } : null,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
}

const protectedTestRouter = router({
  adminOnly: adminProcedure.query(({ ctx }) => ({
    allowed: true,
    role: ctx.user.role,
  })),
});

describe("server-side administrator authorization", () => {
  it("allows an authenticated administrator", async () => {
    const caller = protectedTestRouter.createCaller(makeContext("admin"));
    await expect(caller.adminOnly()).resolves.toEqual({
      allowed: true,
      role: "admin",
    });
  });

  it("rejects an ordinary authenticated user before the resolver runs", async () => {
    const caller = protectedTestRouter.createCaller(makeContext("user"));
    await expect(caller.adminOnly()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("rejects an unauthenticated visitor before the resolver runs", async () => {
    const caller = protectedTestRouter.createCaller(makeContext(null));
    await expect(caller.adminOnly()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});

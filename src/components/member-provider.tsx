"use client";

import { elysia } from "@/lib/backend/config";
import { ConvexMemberProvider } from "@/lib/backend/convex-provider";
import { ApiProvider } from "@/lib/backend/provider";

export const MemberProvider = elysia ? ApiProvider : ConvexMemberProvider;

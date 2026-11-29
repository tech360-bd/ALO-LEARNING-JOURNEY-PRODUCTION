import { NextResponse } from "next/server";
import {
  adminPasswordHashStatus,
  isAdminAuthenticationConfigured,
  isAdminOtpDeliveryConfigured,
  isAdminOtpRequired,
} from "@/lib/auth-config";

export const runtime = "nodejs";

let loggedMisconfig = false;

export async function GET() {
  const authConfigured = isAdminAuthenticationConfigured();
  if (!authConfigured && process.env.NODE_ENV === "production" && !loggedMisconfig) {
    loggedMisconfig = true;
    const hashState = adminPasswordHashStatus().state;
    console.error(
      `[auth/config] Admin authentication not ready (hashState=${hashState}, otpRequired=${isAdminOtpRequired()}, otpDelivery=${isAdminOtpDeliveryConfigured()}).`
    );
  }

  return NextResponse.json(
    {
      required: isAdminOtpRequired(),
      available: isAdminOtpDeliveryConfigured(),
      authConfigured,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

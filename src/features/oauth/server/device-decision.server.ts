import { redirect } from "@sveltejs/kit";
import { approveDevice } from "@/generated/prisma/sql/approveDevice";
import { denyDevice } from "@/generated/prisma/sql/denyDevice";
import { deviceDecision } from "@/generated/prisma/sql/deviceDecision";
import { authPrisma as prisma } from "@/lib/db/auth-prisma";
import { DEVICE_CODE_STATUS, normalizeUserCode } from "@/lib/oauth/device-code";
import { getDeviceApprovalFailureReason } from "./device-approval-validation.server";
import { requireDeviceUserId } from "./device-auth.server";
import {
  buildDeviceCallbackUrl,
  buildDevicePageUrl,
} from "./device-url.server";

export async function completeDeviceCodeDecision(
  request: Request,
  formData: FormData,
  decision: "approve" | "deny",
) {
  const userId = await requireDeviceUserId(
    request,
    buildDeviceCallbackUrl(formData.get("userCode")),
  );
  const rawCode = formData.get("userCode");
  if (typeof rawCode !== "string" || !rawCode.trim()) {
    throw redirect(
      303,
      buildDevicePageUrl({ result: "error", reason: "missing_code" }),
    );
  }

  const userCode = normalizeUserCode(rawCode);
  const now = new Date();
  const [row] = await prisma.$queryRawTyped(deviceDecision(userCode));
  const record = row
    ? {
        id: row.id,
        status: row.status,
        expiresAt: row.expiresAt,
        client: { disabled: row.clientDisabled },
      }
    : null;

  if (!record || getDeviceApprovalFailureReason(record, now)) {
    throw redirect(
      303,
      buildDevicePageUrl({ result: "error", reason: "invalid_or_expired" }),
    );
  }

  const approved = decision === "approve";
  const updated = approved
    ? await prisma.$queryRawTyped(
        approveDevice(
          DEVICE_CODE_STATUS.APPROVED,
          userId,
          record.id,
          DEVICE_CODE_STATUS.PENDING,
          now,
        ),
      )
    : await prisma.$queryRawTyped(
        denyDevice(
          DEVICE_CODE_STATUS.DENIED,
          record.id,
          DEVICE_CODE_STATUS.PENDING,
          now,
        ),
      );
  if (updated.length !== 1) {
    throw redirect(
      303,
      buildDevicePageUrl({ result: "error", reason: "invalid_or_expired" }),
    );
  }

  throw redirect(
    303,
    buildDevicePageUrl({ result: approved ? "approved" : "denied" }),
  );
}

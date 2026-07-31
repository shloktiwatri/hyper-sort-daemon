import { NextResponse } from "next/server";
import { getDaemonStatus, toggleDaemonProcess, readConfig } from "@/app/actions";

export async function GET() {
  const status = await getDaemonStatus();
  const config = await readConfig();
  return NextResponse.json({ ...status, config });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const enable = Boolean(body.enable);
    const result = await toggleDaemonProcess(enable);
    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

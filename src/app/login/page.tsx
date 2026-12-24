import { IDLE_MINUTES } from "@/lib/session";
import LoginForm from "./LoginForm";

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  const notice = q.idle ? `You were signed out after ${IDLE_MINUTES} minutes without activity. Sign in again to continue.`
    : q.expired ? "Your session has ended. Sign in again to continue." : undefined;
  return <LoginForm notice={notice} />;
}

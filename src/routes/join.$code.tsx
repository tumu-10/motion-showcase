import { createFileRoute } from "@tanstack/react-router";
import { AuthFlow } from "@/components/auth/AuthFlow";
import { authService } from "@/lib/auth/auth-service";
import { authStrings } from "@/lib/auth/strings";

export const Route = createFileRoute("/join/$code")({
  head: () => ({
    meta: [
      { title: authStrings.page.inviteTitle },
      { name: "description", content: authStrings.page.inviteDescription },
    ],
  }),
  component: JoinInvitePage,
});

function JoinInvitePage() {
  const { code } = Route.useParams();
  const invite = authService.getInvite(code);
  return (
    <AuthFlow
      mode={invite?.role === "caretaker" ? "caretaker-invite" : "tenant-invite"}
      inviteCode={code}
    />
  );
}

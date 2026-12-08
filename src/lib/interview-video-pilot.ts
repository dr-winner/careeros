// A build-time deployment switch shared by public UI and server routes.
export function isInterviewVideoPilotEnabled() {
  return process.env.NEXT_PUBLIC_CAREEROS_VIDEO_PILOT === "1";
}

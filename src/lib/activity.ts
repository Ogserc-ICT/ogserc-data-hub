/** Requests the page makes on its own (such as checking for new messages) send this header, so they do not count as activity
 * and do not keep an idle session alive (see middleware.ts). Kept apart from session.ts so client code can import it. */
export const NO_ACTIVITY_HEADER = "x-hub-background";

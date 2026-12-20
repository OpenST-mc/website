import { useSession } from "../auth/hooks/useSession";
import { SubmissionView } from "./components/SubmissionView";
import { useSubmission } from "./hooks/useSubmission";

import "../../../css/ArchiveInput.css";
import "./upload.css";

/** Connect the authenticated submission workflow to the page. */
export default function Page() {
  const { user, status } = useSession();
  const submission = useSubmission(user, status);
  return <SubmissionView submission={submission} />;
}

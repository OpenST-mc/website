import { useSession } from '../../hooks/useSession';
import { useSubmission } from './useSubmission';
import { SubmissionView } from './SubmissionView';
import '../../../css/ArchiveInput.css';
import './upload.css';

/** Connect the authenticated submission workflow to the page. */
export default function Page() {
  const { user, status } = useSession();
  const submission = useSubmission(user, status);
  return <SubmissionView submission={submission} />;
}

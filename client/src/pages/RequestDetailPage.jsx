import { useParams } from 'react-router-dom';
import Placeholder from '../components/Placeholder';

export default function RequestDetailPage() {
  const { id } = useParams();
  return (
    <Placeholder
      title={`Request ${id}`}
      feature="F9–F14 · shared by all roles"
      todo={[
        'Header: request #, service, <StatusBadge>, urgency, <DeadlineChip>, people',
        'Tabs: overview, evidence, decision, peer-to-peer (getRequest)',
        'Timeline from getRequestEvents, newest first',
        'Action panel driven by request.availableActions from the API',
        'Doctor: respond / request P2P / withdraw / appeal · Reviewer: claim / decide / P2P outcome',
        'On 409 STATUS_CONFLICT: toast and refetch',
      ]}
    />
  );
}

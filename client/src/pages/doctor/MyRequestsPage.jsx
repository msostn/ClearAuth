import Placeholder from '../../components/Placeholder';

export default function MyRequestsPage() {
  return (
    <Placeholder
      title="My requests"
      feature="Day 2 · doctor"
      todo={[
        'Stat cards: drafts, awaiting my response, denied (action needed), approved this month',
        'Table: request #, patient, service, urgency, <StatusBadge>, <DeadlineChip>, updated',
        'Filters: status, urgency, search · data from listRequests(filters)',
        'Empty state with a "New request" button; skeleton while loading',
      ]}
    />
  );
}

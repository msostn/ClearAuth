import Placeholder from '../../components/Placeholder';

export default function ReviewQueuePage() {
  return (
    <Placeholder
      title="Review queue"
      feature="F8"
      todo={[
        'Tabs: unclaimed · my reviews · peer-to-peer → listRequests({ queue })',
        'Overdue rows pinned on top with a red left border; then sorted by deadline',
        '"Only my specialty" toggle',
        'Claim button → claimRequest(id), then open the detail page',
      ]}
    />
  );
}

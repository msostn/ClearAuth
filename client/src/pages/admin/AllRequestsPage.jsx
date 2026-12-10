import Placeholder from '../../components/Placeholder';

export default function AllRequestsPage() {
  return (
    <Placeholder
      title="All requests"
      feature="hospital admin"
      todo={['Paginated table via listRequests({ status, overdue, page })', 'Filters: status, overdue only']}
    />
  );
}

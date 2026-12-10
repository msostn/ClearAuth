import Placeholder from '../../components/Placeholder';

export default function HospitalDashboardPage() {
  return (
    <Placeholder
      title="Hospital dashboard"
      feature="F15"
      todo={[
        'KPI cards from getHospitalDashboard: open, overdue, approval rate, avg decision hours, P2P overturns',
        'Overdue requests table with <DeadlineChip>',
        'Stretch (F18): requests-by-status bar chart',
      ]}
    />
  );
}

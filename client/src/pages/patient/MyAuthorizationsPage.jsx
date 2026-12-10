import Placeholder from '../../components/Placeholder';

export default function MyAuthorizationsPage() {
  return (
    <Placeholder
      title="My authorizations"
      feature="F14"
      todo={[
        'Cards from listRequests(): service, requested by, <StatusBadge audience="patient">',
        'Plain-language next step and expected decision date',
        'If denied: reason in plain words and an "Your appeal rights" box',
        'Never show reviewer notes or clinical evidence (the API strips them too)',
      ]}
    />
  );
}

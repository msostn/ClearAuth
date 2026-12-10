import { Link } from 'react-router-dom';

export default function ForbiddenPage() {
  return (
    <div className="p-8 text-center">
      <h1 className="text-2xl font-semibold">You don't have access to this page</h1>
      <Link to="/" className="mt-4 inline-block text-sm text-teal-700 hover:underline">
        Go to your home page
      </Link>
    </div>
  );
}

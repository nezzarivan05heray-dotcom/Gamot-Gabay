import { Link } from 'react-router-dom';
import { Compass, ShieldOff } from 'lucide-react';
import { Button } from '../components/ui.jsx';

export default function NotFound({ forbidden }) {
  const Icon = forbidden ? ShieldOff : Compass;
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-slate-500"><Icon size={26} /></div>
      <h1 className="text-xl font-bold text-slate-900">{forbidden ? 'Access restricted' : 'Page not found'}</h1>
      <p className="mt-1 max-w-sm text-sm text-slate-500">{forbidden ? 'Your role does not have permission to open this page.' : 'The page you are looking for does not exist.'}</p>
      <Link to="/" className="mt-5"><Button>Back to dashboard</Button></Link>
    </div>
  );
}

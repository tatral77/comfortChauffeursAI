import { LoadingState } from '../components/LoadingState';

export default function Loading() {
  return (
    <div style={{ minHeight: '50vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <LoadingState message="Loading..." />
    </div>
  );
}

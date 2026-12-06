import { LocalchemyMark } from './localchemy-mark';

/** The same logo and wordmark on the homepage and in Studio. */
export function Brand() {
  return <span className="localchemy-brand"><LocalchemyMark /><span>Localchemy</span></span>;
}

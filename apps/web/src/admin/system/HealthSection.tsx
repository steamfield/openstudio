/** Presents database, disk and uptime health as a compact table. */
import type { SystemStatus } from '../../accounts/api';
import { Badge } from '../../ui';
import { memberDate, memberTime } from '../member-times';
import { SystemSection } from './SystemSection';
import { bytesLabel, uptimeLabel } from './sizes';

/** Leaves disk health unknown when capacity cannot be read.
 * @throws RangeError when the server's start timestamp cannot be formatted as a date.
 */
export function HealthSection({ status }: { status: SystemStatus }) {
  const { disk, warning } = status.storage;
  const percent = disk
    ? Math.round(((disk.totalBytes - disk.freeBytes) / disk.totalBytes) * 100)
    : 0;
  const now = Date.now();
  return (
    <SystemSection title="Health">
      <table aria-label="Health" className="type-caption w-full text-left">
        <tbody className="divide-y divide-line">
          <tr>
            <th scope="row" className="py-2 pr-4 font-medium">
              Database
            </th>
            <td className="pr-4">
              <Badge tone="done">OK</Badge>
            </td>
            <td>
              server.db, {bytesLabel(status.database.bytes)}, schema version{' '}
              {status.database.schema}
            </td>
          </tr>
          <tr>
            <th scope="row" className="py-2 pr-4 font-medium">
              Disk
            </th>
            <td className="pr-4">
              <Badge tone={!disk ? 'neutral' : warning === 'low' ? 'warning' : 'done'}>
                {!disk ? 'Unknown' : warning === 'low' ? `${percent}% used` : 'OK'}
              </Badge>
            </td>
            <td>{disk ? `${bytesLabel(disk.freeBytes)} free` : ''}</td>
          </tr>
          <tr>
            <th scope="row" className="py-2 pr-4 font-medium">
              Running since
            </th>
            <td />
            <td>
              {memberDate(status.process.startedAt, now)} at {memberTime(status.process.startedAt)},{' '}
              {uptimeLabel(status.process.startedAt, now)}
            </td>
          </tr>
        </tbody>
      </table>
    </SystemSection>
  );
}

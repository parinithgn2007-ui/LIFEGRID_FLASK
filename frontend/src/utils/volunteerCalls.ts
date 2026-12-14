import type { Incident } from '../types/lifegrid';

export interface VolunteerCallProgress {
  requiredVolunteers: number;
  acceptedVolunteers: number;
  remainingVolunteers: number;
  acceptedCallSigns: string[];
  isOpen: boolean;
}

const REQUIRED_MARKER = '[LIFEGRID_CALL_REQUIRED=';
const ACCEPTED_MARKER = '[LIFEGRID_CALL_ACCEPTED=';

export function getVolunteerCallProgress(
  incident: Incident
): VolunteerCallProgress | null {
  let callEntryIndex = -1;
  let requiredVolunteers = 0;

  incident.timeline.forEach((entry, index) => {
    const markerIndex = entry.note.indexOf(REQUIRED_MARKER);
    if (markerIndex < 0) return;

    const valueStart = markerIndex + REQUIRED_MARKER.length;
    const valueEnd = entry.note.indexOf(']', valueStart);
    if (valueEnd < 0) return;

    const value = Number(entry.note.slice(valueStart, valueEnd));
    if (Number.isInteger(value) && value > 0) {
      callEntryIndex = index;
      requiredVolunteers = value;
    }
  });

  if (callEntryIndex < 0) return null;

  const accepted = new Set<string>();
  incident.timeline.slice(callEntryIndex + 1).forEach((entry) => {
    let cursor = 0;
    while (cursor < entry.note.length) {
      const markerIndex = entry.note.indexOf(ACCEPTED_MARKER, cursor);
      if (markerIndex < 0) break;

      const valueStart = markerIndex + ACCEPTED_MARKER.length;
      const valueEnd = entry.note.indexOf(']', valueStart);
      if (valueEnd < 0) break;

      const callSign = entry.note.slice(valueStart, valueEnd).trim();
      if (callSign) accepted.add(callSign);
      cursor = valueEnd + 1;
    }
  });

  const acceptedCallSigns = Array.from(accepted);
  const acceptedVolunteers = acceptedCallSigns.length;
  const remainingVolunteers = Math.max(0, requiredVolunteers - acceptedVolunteers);

  return {
    requiredVolunteers,
    acceptedVolunteers,
    remainingVolunteers,
    acceptedCallSigns,
    isOpen:
      remainingVolunteers > 0 &&
      incident.status !== 'resolved' &&
      incident.verificationStatus !== 'rejected',
  };
}

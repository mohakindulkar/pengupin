'use strict';
// What was done today: how long each session was and how often someone came back. Nothing else, and only for today.
const MOST = 30;

/** The record of today with one more session in it. A new day starts empty. */
function add(record, { minutes, returns }, date) {
  const before = record && record.date === date ? record.sessions : [];
  if (!(minutes >= 1)) return { date, sessions: before }; // a false start is not a session
  return { date, sessions: [...before, { minutes: Math.round(minutes), returns: returns || 0 }].slice(-MOST) };
}

/** Only what is from today and makes sense, whatever the file says. */
function read(record, date) {
  if (!record || record.date !== date || !Array.isArray(record.sessions)) return [];
  return record.sessions.filter((s) => s && s.minutes >= 1 && s.minutes < 1440 && s.returns >= 0);
}

module.exports = { add, read };

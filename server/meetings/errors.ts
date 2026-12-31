export class MeetingError extends Error {
  publicCode?:string;
  constructor(public status: number, message: string) { super(message); }
}

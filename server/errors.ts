import type { Person } from '../shared/types.ts'

/** A refusal the person can act on; the message is shown to them as is. */
export class AppError extends Error {
  code: string
  status: number
  person: Person | undefined

  constructor(code: string, message: string, status = 400, person?: Person) {
    super(message)
    this.code = code
    this.status = status
    this.person = person
  }
}

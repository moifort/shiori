import * as repository from '~/system/gemini/repository'
import { freeSearchesSpent } from '~/system/gemini/usage'
import { createLogger } from '~/system/logger'

const logger = createLogger('gemini')

/** Whether this month's grounded calls still fit in Gemini's free searches, give or take the
 *  margin: a lookup made now costs nobody anything. A counter that cannot be read answers no,
 *  so a lookup is metered rather than given away. */
export const freeSearchesLeft = async (): Promise<boolean> => {
  try {
    return !freeSearchesSpent(
      await repository.findGroundedCalls(new Date().toISOString().slice(0, 7)),
    )
  } catch (error) {
    logger.warn('grounded calls not read', { error })
    return false
  }
}

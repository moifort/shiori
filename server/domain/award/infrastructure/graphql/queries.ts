import { AwardSectionType } from '~/domain/award/infrastructure/graphql/types'
import { AwardUseCase } from '~/domain/award/use-case'
import { ReleaseFormatEnum } from '~/domain/discovery/infrastructure/graphql/types'
import { builder } from '~/domain/shared/graphql/builder'
import { languageOf } from '~/domain/shared/language'

builder.queryFields((t) => ({
  awardSections: t.field({
    type: [AwardSectionType],
    description:
      'The novels the latest ceremony of each literary award crowned, one section per ' +
      'genre the reader reads most — three at most, the most read first — in one format, with where their ' +
      'edition stands in the app’s language. A novel two genres’ awards crowned is in ' +
      'one section only: the genre whose own award crowned it, else the one read most. ' +
      'Empty when the reader reads no genre with awards enough.',
    args: { format: t.arg({ type: ReleaseFormatEnum, required: true }) },
    resolve: (_root, { format }, context) =>
      AwardUseCase.sections(context.userId, format, languageOf(context.event)),
  }),
}))

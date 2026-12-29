import { Card, CardBody, CardHeader } from '@heroui/card'
import { Ratings } from '~/components/patch/rating/Ratings'
import {
  PATCH_TAB_CARD_CLASS,
  PATCH_TAB_SECTION_CLASS
} from '~/components/patch/tabCardClasses'

interface Props {
  id: number
}

export const RatingTab = ({ id }: Props) => {
  return (
    <Card className={PATCH_TAB_CARD_CLASS}>
      <CardHeader className={PATCH_TAB_SECTION_CLASS}>
        <h2 className="text-2xl font-medium">游戏评价</h2>
      </CardHeader>
      <CardBody className={PATCH_TAB_SECTION_CLASS}>
        <div className="space-y-2 text-default-600">
          <p>您可以发布对于这个游戏的看法, 建议填写一定字数的短评。</p>
        </div>

        <Ratings id={Number(id)} />
      </CardBody>
    </Card>
  )
}

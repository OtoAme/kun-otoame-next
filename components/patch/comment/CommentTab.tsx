import { Card, CardBody, CardHeader } from '@heroui/card'
import { Comments } from '~/components/patch/comment/Comments'
import {
  PATCH_TAB_CARD_CLASS,
  PATCH_TAB_SECTION_CLASS
} from '~/components/patch/tabCardClasses'

interface Props {
  id: number
}

export const CommentTab = ({ id }: Props) => {
  return (
    <Card className={PATCH_TAB_CARD_CLASS}>
      <CardHeader className={PATCH_TAB_SECTION_CLASS}>
        <h2 className="text-2xl font-medium">游戏评论</h2>
      </CardHeader>
      <CardBody className={PATCH_TAB_SECTION_CLASS}>
        <div className="space-y-2 text-default-600">
          <p className="mb-4">
            要反馈游戏资源问题，请在对应资源卡片点击「报告问题」，选择具体问题后提交；游戏资料问题请点击上方的「游戏反馈」。在评论区留言不会进入问题处理。
          </p>
        </div>

        <Comments id={Number(id)} />
      </CardBody>
    </Card>
  )
}

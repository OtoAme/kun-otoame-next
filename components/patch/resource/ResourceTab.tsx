import { Card, CardBody, CardHeader } from '@heroui/card'
import { Resources } from '~/components/patch/resource/Resource'

// On phones the resource tab drops its outer card so the resource group card
// is the outermost frame; the other detail tabs keep their card.
const TAB_CARD_CLASS =
  'p-1 sm:p-8 max-sm:overflow-visible max-sm:bg-transparent max-sm:p-0 max-sm:shadow-none'
const TAB_SECTION_CLASS = 'p-4 max-sm:px-0'

interface Props {
  id: number
  vndbId: string
}

export const ResourceTab = ({ id, vndbId }: Props) => {
  return (
    <Card className={TAB_CARD_CLASS}>
      <CardHeader className={TAB_SECTION_CLASS}>
        <h2 className="text-2xl font-medium">资源链接</h2>
      </CardHeader>
      <CardBody className={TAB_SECTION_CLASS}>
        <div className="space-y-2 text-default-600">
          <p>
            请注意, 本站的 OtomeGame 下载资源和补丁均来自互联网或用户上传,
            请自行鉴别资源安全性。
          </p>
          <p>
            如果您要发布资源, 请您选择正确的资源分类, 并仔细编写注意事项,
            以免其它用户产生困扰。
          </p>
          <p className="font-bold">
            使用资源前请认真阅读资源的备注（如果有）, 以免产生问题。
          </p>
        </div>

        <Resources id={Number(id)} vndbId={vndbId} />
      </CardBody>
    </Card>
  )
}

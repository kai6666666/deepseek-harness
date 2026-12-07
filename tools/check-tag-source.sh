#!/bin/sh
# 发版前自检：某个 tag 解析到的 commit 是否就是目标 ref 的 head。
#
# 为什么需要它：GitHub Release 页的「Source code (zip/tar.gz)」是**按 tag 指向的 commit**
# 现场打的快照。只换资产（upload --clobber）而不移动 tag，就会出现
# 「安装包是新的、源码还是上周的」这种假象（vc188 发布时真踩过）。
#
# 用法：
#   sh tools/check-tag-source.sh v0.2.2-rc.5                 # 对比 refs/heads/main
#   sh tools/check-tag-source.sh v0.2.2-rc.5 refs/heads/main
#   REMOTE=upstream sh tools/check-tag-source.sh <tag>
#
# 退出码：0 = 一致；1 = 不一致（会打印修正命令）
set -u
TAG=${1:-}
REF=${2:-refs/heads/main}
REMOTE=${REMOTE:-origin}
[ -n "$TAG" ] || { echo "用法: sh tools/check-tag-source.sh <tag> [ref]"; exit 2; }

resolve_tag() {
    # annotated tag 优先取解引用后的 commit（^{}），没有就取轻量 tag 自身
    peelled=$(git ls-remote --tags "$REMOTE" "refs/tags/$TAG^{}" 2>/dev/null | awk '{print $1}' | head -1)
    if [ -n "$peelled" ]; then
        printf '%s' "$peelled"
    else
        git ls-remote --tags "$REMOTE" "refs/tags/$TAG" 2>/dev/null | awk '{print $1}' | head -1
    fi
}

TAG_SHA=$(resolve_tag)
REF_SHA=$(git ls-remote "$REMOTE" "$REF" 2>/dev/null | awk '{print $1}' | head -1)

if [ -z "$TAG_SHA" ]; then
    echo "✗ 远端找不到 tag: $TAG"
    exit 2
fi
if [ -z "$REF_SHA" ]; then
    echo "✗ 远端找不到 ref: $REF"
    exit 2
fi

printf 'tag  %-24s %s\n' "$TAG" "$TAG_SHA"
printf 'ref  %-24s %s\n' "$REF" "$REF_SHA"

if [ "$TAG_SHA" = "$REF_SHA" ]; then
    echo "✓ tag 与 $REF 指向同一提交 —— Release 页的 Source code 就是最新源码"
    exit 0
fi

# tag 落在 ref 历史里（发布之后又往 ref 追加了提交）属于正常：
# Release 的源码快照本来就该停在**发布那一刻**。只有「tag 不在 ref 历史里」才是错的
# （说明源码不是这条线上的东西）。
git fetch -q "$REMOTE" "$REF:refs/remotes/$REMOTE/_cts_tmp" 2>/dev/null || true
if git rev-list "$REF_SHA" 2>/dev/null | grep -qx "$TAG_SHA"; then
    AHEAD=$(git rev-list --count "$TAG_SHA..$REF_SHA" 2>/dev/null || echo '?')
    echo "△ tag 是 $REF 的祖先：$REF 在其后又追加了 $AHEAD 个提交"
    echo "  这是正常的（Release 源码快照停在发布那一刻）；只有发布当时必须一致。"
    echo "  若要让源码快照追平最新："
    echo "    git tag -f -a $TAG $REF_SHA -m '$TAG: 追平 $REF'"
    echo "    git push -f $REMOTE refs/tags/$TAG"
    exit 0
fi

echo "✗ tag 不在 $REF 的历史里：Release 页的 Source code 会停在 $TAG_SHA 那个提交"
echo "  修正（会重写远端 tag，仅用于自管发行线的场景）："
echo "    git tag -f -a $TAG $REF_SHA -m '$TAG: 资产与源码均更新到 $REF'"
echo "    git push -f $REMOTE refs/tags/$TAG"
exit 1

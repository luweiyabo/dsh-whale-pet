<div align="center">

<img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/assets/plugin-logo.png" width="180" alt="dsh-whale-pet Logo">

# dsh-whale-pet

让大肥鱼住进 DeepSeek Harness：感知工作状态、回应互动，并在屏幕上自由漫游。

[![npm version](https://img.shields.io/npm/v/%40luweiyabo%2Fdsh-whale-pet?style=flat-square&logo=npm&label=npm)](https://www.npmjs.com/package/@luweiyabo/dsh-whale-pet)
[![npm downloads](https://img.shields.io/npm/dm/%40luweiyabo%2Fdsh-whale-pet?style=flat-square&logo=npm&label=downloads)](https://www.npmjs.com/package/@luweiyabo/dsh-whale-pet)
[![GitHub stars](https://img.shields.io/github/stars/luweiyabo/dsh-whale-pet?style=flat-square&logo=github)](https://github.com/luweiyabo/dsh-whale-pet/stargazers)
[![GitHub issues](https://img.shields.io/github/issues/luweiyabo/dsh-whale-pet?style=flat-square&logo=github)](https://github.com/luweiyabo/dsh-whale-pet/issues)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://github.com/luweiyabo/dsh-whale-pet/blob/main/LICENSE)
[![DeepSeek Harness](https://img.shields.io/badge/DeepSeek_Harness-Web-2f81f7?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness)
[![Awesome DSH Plugin](https://awesome-dsh-plugin.com/badge.svg)](https://awesome-dsh-plugin.com)

[English](https://github.com/luweiyabo/dsh-whale-pet/blob/main/README_EN.md) · [预览](#功能预览) · [社区项目](#社区项目) · [安装](#安装) · [使用](#如何使用) · [功能](#功能说明) · [动作](#动作展示) · [配置](#配置与数据) · [问题反馈](https://github.com/luweiyabo/dsh-whale-pet/issues)

</div>

dsh-whale-pet 是一个面向 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的开源大肥鱼桌宠插件。它会根据 Agent 的思考、编码、工具调用、等待和错误等状态自动切换动作，也支持点击回应、拖拽、屏幕漫游、自定义动画、触发规则、余额与套餐额度查询、回合完成提示。

插件包含 **95 个 640×360 透明 WebM 动画**，界面覆盖 Harness 内置的全部 8 种语言（中文、English、日本語、Español、Français、Deutsch、Русский、Português），设置修改后自动保存并热生效。

## 功能预览

### 设置与动作管理

<table>
  <tr>
    <td align="center"><img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/screenshots/settings-overview.png" width="420" alt="大肥鱼桌宠设置界面"><br><strong>集中设置</strong></td>
    <td align="center"><img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/screenshots/action-browser.png" width="420" alt="分类浏览和预览动作"><br><strong>动作分类、搜索与预览</strong></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/screenshots/custom-actions-and-rules.png" width="680" alt="自定义动作和事件触发规则"><br><strong>自定义动作与触发规则</strong></td>
  </tr>
</table>

### 桌面交互与状态信息

<table>
  <tr>
    <td align="center"><img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/screenshots/click-to-move.png" width="300" alt="点击页面移动桌宠"><br><strong>点击移动</strong></td>
    <td align="center"><img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/screenshots/context-menu.png" width="300" alt="桌宠右键快捷菜单"><br><strong>右键快捷菜单</strong></td>
    <td align="center"><img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/screenshots/balance-bubble.png" width="300" alt="账户余额气泡"><br><strong>账户余额气泡</strong></td>
  </tr>
  <tr>
    <td colspan="3" align="center"><img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/screenshots/i18n.png" width="680" alt="多语言界面"><br><strong>多语言界面（8 种语言）</strong></td>
  </tr>
</table>

## 动作展示

以下按运行时分类展示全部 **16 个分类、95 个动作**。预览为 240×135、5 FPS 的低帧率循环 GIF；将鼠标悬停在图片上可查看中文动作名。

### 待机（1）

<p>
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/idle/breathing.gif" width="160" alt="待机呼吸休闲" title="待机呼吸休闲">
</p>

### 转向（1）

<p>
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/turn/looking_around.gif" width="160" alt="东张西望" title="东张西望">
</p>

### 移动（4）

<p>
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/moves/floating_steps.gif" width="160" alt="原地漂浮踏步" title="原地漂浮踏步">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/moves/crab_walk.gif" width="160" alt="螃蟹走路" title="螃蟹走路">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/moves/running_trip.gif" width="160" alt="原地左转奔跑摔跤" title="原地左转奔跑摔跤">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/moves/target_point_run.gif" width="160" alt="预备姿势奔跑" title="预备姿势奔跑">
</p>

### 点击回应（6）

<p>
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/clicks/happy_hop.gif" width="160" alt="开心跃动" title="开心跃动">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/clicks/shy_surprise.gif" width="160" alt="害羞惊讶" title="害羞惊讶">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/clicks/tsundere_pout.gif" width="160" alt="傲娇生气" title="傲娇生气">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/clicks/ticklish_giggle.gif" width="160" alt="挠痒咯咯笑" title="挠痒咯咯笑">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/clicks/cheerful_wave.gif" width="160" alt="元气挥手" title="元气挥手">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/clicks/arrival_wave.gif" width="160" alt="原地挥手打招呼" title="原地挥手打招呼">
</p>

### 拖拽（2）

<p>
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/drag/dragged_in_midair.gif" width="160" alt="被鼠标拖拽悬空反馈" title="被鼠标拖拽悬空反馈">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/drag/turn_into_ball.gif" width="160" alt="快速甩出后变成球" title="快速甩出后变成球">
</p>

### 日常（10）

<p>
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/daily/maid_curtsy.gif" width="160" alt="女仆屈膝礼仪" title="女仆屈膝礼仪">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/daily/big_stretch.gif" width="160" alt="超大伸懒腰" title="超大伸懒腰">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/daily/gentle_spin.gif" width="160" alt="小幅度原地旋转展示" title="小幅度原地旋转展示">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/daily/sleepy_yawn.gif" width="160" alt="哈欠连天" title="哈欠连天">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/daily/quick_nap.gif" width="160" alt="原地小憩沉眠" title="原地小憩沉眠">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/daily/startled_awake.gif" width="160" alt="打瞌睡被惊醒" title="打瞌睡被惊醒">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/daily/morning_brushing.gif" width="160" alt="晨间刷牙" title="晨间刷牙">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/daily/mirror_check.gif" width="160" alt="照镜子" title="照镜子">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/daily/outfit_color_try_on.gif" width="160" alt="整体换装试色" title="整体换装试色">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/daily/attentive_listening.gif" width="160" alt="侧耳倾听" title="侧耳倾听">
</p>

### 工作（3）

<p>
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/work/taking_notes.gif" width="160" alt="轻快记录文字" title="轻快记录文字">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/work/coding.gif" width="160" alt="写代码" title="写代码">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/work/deep_thought.gif" width="160" alt="深度思考碎碎念" title="深度思考碎碎念">
</p>

### 游戏（9）

<p>
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/games/solving_a_rubiks_cube.gif" width="160" alt="专心玩魔方" title="专心玩魔方">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/games/playing_with_a_toy_car.gif" width="160" alt="蹲下玩玩具汽车" title="蹲下玩玩具汽车">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/games/gaming_rage.gif" width="160" alt="玩游戏气急败坏" title="玩游戏气急败坏">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/games/water_gun_play.gif" width="160" alt="玩水枪" title="玩水枪">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/games/rocking_horse.gif" width="160" alt="骑木马" title="骑木马">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/games/kicking_a_shuttlecock.gif" width="160" alt="踢毽子" title="踢毽子">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/games/spinning_a_top.gif" width="160" alt="抽陀螺" title="抽陀螺">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/games/playing_gomoku.gif" width="160" alt="下五子棋" title="下五子棋">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/games/playground_swing.gif" width="160" alt="荡秋千" title="荡秋千">
</p>

### 音乐舞蹈（6）

<p>
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/music/carefree_humming.gif" width="160" alt="悠闲哼歌" title="悠闲哼歌">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/music/playing_the_violin.gif" width="160" alt="小提琴演奏" title="小提琴演奏">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/music/elegant_maid_dance.gif" width="160" alt="优雅女仆舞" title="优雅女仆舞">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/music/light_sway_dance.gif" width="160" alt="轻快摇摆舞" title="轻快摇摆舞">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/music/cute_otaku_dance.gif" width="160" alt="可爱宅舞" title="可爱宅舞">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/music/playing_the_flute.gif" width="160" alt="吹笛子" title="吹笛子">
</p>

### 美食（12）

<p>
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/food/eating_snacks.gif" width="160" alt="大口吃零食" title="大口吃零食">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/food/caught_snacking.gif" width="160" alt="偷吃零食被抓住" title="偷吃零食被抓住">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/food/eating_rice.gif" width="160" alt="吃白饭" title="吃白饭">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/food/eating_breakfast.gif" width="160" alt="吃早餐" title="吃早餐">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/food/eating_lunch.gif" width="160" alt="吃午餐" title="吃午餐">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/food/eating_dinner.gif" width="160" alt="吃晚餐" title="吃晚餐">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/food/melting_ice_cream.gif" width="160" alt="吃冰淇淋融化" title="吃冰淇淋融化">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/food/eating_watermelon.gif" width="160" alt="吃西瓜" title="吃西瓜">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/food/eating_hotpot.gif" width="160" alt="涮火锅" title="涮火锅">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/food/eating_hairy_crab.gif" width="160" alt="吃大闸蟹" title="吃大闸蟹">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/food/eating_candied_haw.gif" width="160" alt="吃糖葫芦" title="吃糖葫芦">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/food/eating_longevity_noodles.gif" width="160" alt="吃长寿面" title="吃长寿面">
</p>

### 节日（20）

<p>
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/festivals/moon_festival.gif" width="160" alt="中秋赏月吃月饼" title="中秋赏月吃月饼">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/festivals/setting_off_fireworks.gif" width="160" alt="放烟花" title="放烟花">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/festivals/opening_a_gift.gif" width="160" alt="拆礼物" title="拆礼物">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/festivals/eating_zongzi.gif" width="160" alt="吃粽子" title="吃粽子">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/festivals/eating_tangyuan.gif" width="160" alt="吃汤圆" title="吃汤圆">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/festivals/eating_dumplings.gif" width="160" alt="吃饺子" title="吃饺子">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/festivals/eating_qingtuan.gif" width="160" alt="吃青团" title="吃青团">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/festivals/eating_laba_congee.gif" width="160" alt="吃腊八粥" title="吃腊八粥">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/festivals/eating_rice_cake.gif" width="160" alt="吃年糕" title="吃年糕">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/festivals/eating_chongyang_cake.gif" width="160" alt="吃重阳糕" title="吃重阳糕">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/festivals/receiving_a_red_envelope.gif" width="160" alt="收红包" title="收红包">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/festivals/lion_dance.gif" width="160" alt="舞狮头" title="舞狮头">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/festivals/writing_the_fu_character.gif" width="160" alt="写福字" title="写福字">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/festivals/qixi_needlework.gif" width="160" alt="穿针乞巧" title="穿针乞巧">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/festivals/decorating_a_christmas_tree.gif" width="160" alt="装点圣诞树" title="装点圣诞树">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/festivals/halloween_trick_or_treat.gif" width="160" alt="讨糖南瓜灯" title="讨糖南瓜灯">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/festivals/chongyang_chrysanthemums.gif" width="160" alt="插茱萸赏菊" title="插茱萸赏菊">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/festivals/releasing_a_river_lantern.gif" width="160" alt="放河灯" title="放河灯">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/festivals/cute_little_ghost.gif" width="160" alt="萌化小幽灵" title="萌化小幽灵">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/festivals/releasing_a_sky_lantern.gif" width="160" alt="放孔明灯" title="放孔明灯">
</p>

### 四季（4）

<p>
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/seasonal/building_a_snowman.gif" width="160" alt="堆雪人" title="堆雪人">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/seasonal/cooling_with_a_hand_fan.gif" width="160" alt="摇扇纳凉" title="摇扇纳凉">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/seasonal/buried_in_autumn_leaves.gif" width="160" alt="被落叶淹没" title="被落叶淹没">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/seasonal/flying_a_kite.gif" width="160" alt="放风筝" title="放风筝">
</p>

### 魔术（3）

<p>
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/magic/dove_magic.gif" width="160" alt="变鸽子魔术" title="变鸽子魔术">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/magic/flower_conjuring.gif" width="160" alt="凭空生花魔术" title="凭空生花魔术">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/magic/card_magic.gif" width="160" alt="扑克魔术" title="扑克魔术">
</p>

### 趣味（9）

<p>
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/fun/inflating_a_balloon.gif" width="160" alt="吹气球" title="吹气球">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/fun/animal_parade.gif" width="160" alt="动物环绕" title="动物环绕">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/fun/three_ball_juggling.gif" width="160" alt="三球抛接" title="三球抛接">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/fun/butterflies_and_blossoms.gif" width="160" alt="蝴蝶蜜蜂环绕头顶开花" title="蝴蝶蜜蜂环绕头顶开花">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/fun/petting_a_cat.gif" width="160" alt="撸猫" title="撸猫">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/fun/jump_and_smash.gif" width="160" alt="原地跳跃抓碎头顶物品" title="原地跳跃抓碎头顶物品">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/fun/desk_tap.gif" width="160" alt="敲击桌面互动" title="敲击桌面互动">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/fun/gravity_squash.gif" width="160" alt="重力下蹲压缩" title="重力下蹲压缩">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/fun/jump_scare.gif" width="160" alt="被吓一跳" title="被吓一跳">
</p>

### 大肥鱼特色（3）

<p>
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/special/whale_bubbles.gif" width="160" alt="鲸鱼吐泡泡特效" title="鲸鱼吐泡泡特效">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/special/blue_whale_appears.gif" width="160" alt="蓝鲸现世" title="蓝鲸现世">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/special/whale_tail_slap.gif" width="160" alt="用鲸鱼尾巴拍打地面" title="用鲸鱼尾巴拍打地面">
</p>

### 梗图（2）

<p>
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/memes/eating_tokens.gif" width="160" alt="吃 Token" title="吃 Token">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/memes/yeah_what_should_we_eat.gif" width="160" alt="是啊，吃什么？" title="是啊，吃什么？">
</p>

## 安装

### 环境要求

| 项目 | 要求 |
|---|---|
| 插件本身 | `@luweiyabo/dsh-whale-pet` 0.4.x（以 npm `latest` 为准；`dsh plugin ... add` 默认安装最新版） |
| DeepSeek Harness | `^0.1.0-rc.6 \|\| ^0.1.2-rc.1 \|\| ^0.2.0-rc.2 \|\| ^0.2.2-rc.1 \|\| ^0.3.0-rc.1 \|\| ^0.4.0-alpha.1`（`package.json` 的 `engines.dsh`，DSH 按它判定兼容；已在 0.4.0-alpha.1 的 Web profile 实测） |
| Node.js | `^22.19.0 \|\| >=24.0.0`（插件 `engines.node`，只是 npm 安装提示）；**DSH 0.3.0 与 0.4.0 自身要求 Node 24.22.3+（24.x）或 26.13.1+**，实际以 DSH 的 `engines.node` 为准 |
| pnpm | 可在命令行中使用；`dsh plugin` 会把插件管理命令转发给 pnpm |

### 从 npm 安装

插件按 DSH 的 Web 客户端加载，Web 与桌面端共用同一套界面；下面的命令以 `web` profile 为例：

```sh
dsh plugin --profile web add @luweiyabo/dsh-whale-pet
```

安装完成后重启 Web profile：

```sh
dsh web
```

宠物默认显示在页面右下角。

> 若安装命令不指定版本，实际装到的版本以 [npm](https://www.npmjs.com/package/@luweiyabo/dsh-whale-pet) 上的 `latest` 为准；需要锁定版本时写成：
>
> ```sh
> dsh plugin --profile web add @luweiyabo/dsh-whale-pet@x.y.z
> ```
>

> 或者直接从 GitHub 安装：
>
> ```sh
> dsh plugin --profile web add github:luweiyabo/dsh-whale-pet
> ```

同一 Web profile 只能保留一种安装来源。切换 npm、GitHub 或本地源码版本前，请先卸载当前版本；否则多个包会同时声明 `whale-pet` loader entry，导致 DSH 启动失败。

### 从 desktop 安装

DSH Desktop 使用独立的 `desktop` profile，和 Web profile 互不影响，可以直接把插件装进桌面端：

1. 打开 DSH Desktop，进入左侧 **插件** 页（插件管理器）。
2. 点 **添加插件**，在「包名或地址」里填入 `@luweiyabo/dsh-whale-pet`（也可以填 GitHub 仓库地址或本地目录路径）。
3. 等待安装完成后按提示启用；如果提示需要重启，完全退出 DSH Desktop 再重新打开，宠物会出现在窗口右下角。

桌面端「插件」页里也可以对已安装的插件执行更新、停用和卸载；更新后同样按提示重启。

### 从本地源码安装

在仓库根目录执行：

```sh
dsh plugin --profile web add .
```

### 更新

```sh
dsh plugin --profile web update @luweiyabo/dsh-whale-pet
```

### 卸载

```sh
dsh plugin --profile web remove @luweiyabo/dsh-whale-pet
```

卸载后重新启动 `dsh web`。用户上传的动作保存在 `$DSH_HOME/whale-pet/actions/`，卸载插件不会自动删除这些文件。

## 开发

```sh
git clone https://github.com/luweiyabo/dsh-whale-pet.git
cd dsh-whale-pet
npm ci
npm run build
dsh plugin --profile web add .
dsh web
```

提交前跑一个入口即可（CI 与 `prepublishOnly` 使用同一脚本）：

```sh
npm run verify   # check（生成物一致性）+ format + lint + test + npm 包内容
npm run lint     # ESLint：no-undef / react-hooks

# 可选：真实 DSH Web 的浏览器冒烟（先 npx playwright install chromium）
DSH_WEB_URL=http://127.0.0.1:62704 npm run test:e2e
```

项目采用 DSH 双半侧插件结构：

- [`lib/index.js`](https://github.com/luweiyabo/dsh-whale-pet/blob/main/lib/index.js)：宿主侧设置、静态动画、自定义动作、模型与余额/套餐额度 API
- [`lib/balance-source.js`](https://github.com/luweiyabo/dsh-whale-pet/blob/main/lib/balance-source.js)：余额来源分类与错误诊断（宿主侧纯函数）
- [`lib/balance-quota.js`](https://github.com/luweiyabo/dsh-whale-pet/blob/main/lib/balance-quota.js)：Codex / OpenCode Go / GLM Coding / MiniMax / 小米 MiMo Token Plan 套餐额度查询
- [`lib/balance-providers.js`](https://github.com/luweiyabo/dsh-whale-pet/blob/main/lib/balance-providers.js)、[`lib/deepseek-balance.js`](https://github.com/luweiyabo/dsh-whale-pet/blob/main/lib/deepseek-balance.js)：钱包余额端点与响应解析
- [`src/client/`](https://github.com/luweiyabo/dsh-whale-pet/tree/main/src/client)：浏览器侧源码
- [`lib/client.js`](https://github.com/luweiyabo/dsh-whale-pet/blob/main/lib/client.js)：由 `src/client/` 生成的浏览器 bundle（不要手改）
- [`cordis.patch.yml`](https://github.com/luweiyabo/dsh-whale-pet/blob/main/cordis.patch.yml)：DSH bundle 挂载声明
- [`assets/plugin-logo.png`](https://github.com/luweiyabo/dsh-whale-pet/blob/main/assets/plugin-logo.png)：插件 Logo（仓库素材，README 通过 raw 链接引用；不随 npm 包分发）
- [`assets/thumb/`](https://github.com/luweiyabo/dsh-whale-pet/tree/main/assets/thumb)：内置透明动画
- [`docs/images/screenshots/`](https://github.com/luweiyabo/dsh-whale-pet/tree/main/docs/images/screenshots)：README 功能预览截图
- [`docs/images/actions/`](https://github.com/luweiyabo/dsh-whale-pet/tree/main/docs/images/actions)：95 个动作的低帧率循环 GIF
- [`materials/references/`](https://github.com/luweiyabo/dsh-whale-pet/tree/main/materials/references)：角色首帧与视觉参考图
- [`materials/videos/`](https://github.com/luweiyabo/dsh-whale-pet/tree/main/materials/videos)：AI 生成的源 MP4（仅用于溯源和再处理，不参与运行时播放）
- [`materials/prompts/`](https://github.com/luweiyabo/dsh-whale-pet/tree/main/materials/prompts)：动画生成提示词
- [`scripts/process-ai-animations.mjs`](https://github.com/luweiyabo/dsh-whale-pet/blob/main/scripts/process-ai-animations.mjs)：从 `materials/videos/` 的源 MP4 重新生成自制 AI 动作的透明 WebM、Safari 静态帧和预览 GIF

4 个自制动作（`arrival_wave` 原地挥手打招呼、`attentive_listening` 侧耳倾听、`target_point_run` 预备姿势奔跑、`turn_into_ball` 变成球）可复现再生成：装好 `ffmpeg` 后执行 `node scripts/process-ai-animations.mjs`。脚本按 HSV 绿色相取紧致二值轮廓，剥离紧贴背景的受污染过渡像素并用两遍 3×3 多数平滑收紧曲线，再以最近干净前景色替换残留边色（去除灰绿/灰青毛边与白灰毛刺），按标准站姿归一化，再让首尾帧统一收口到 [`materials/references/first-frame-transparent.png`](https://github.com/luweiyabo/dsh-whale-pet/blob/main/materials/references/first-frame-transparent.png)，同时刷新静态帧与预览 GIF；替换资源后需递增 `src/client/animations.js` 中对应的 `BUILTIN_ASSET_REVISIONS`。

欢迎提交 [Issue](https://github.com/luweiyabo/dsh-whale-pet/issues) 或 [Pull Request](https://github.com/luweiyabo/dsh-whale-pet/pulls)。提交前请确认测试通过，并避免把 API Key、私有配置或大体积源视频提交到仓库。

## 如何使用

| 操作 | 效果 |
|---|---|
| 单击 | 按头部、身体或尾部播放不同回应；选中后点击页面即可让宠物走过去 |
| 双击 | 播放“蓝鲸现世” |
| 拖拽 | 移动宠物；快速甩出时蹲下变成球并随滑行速度旋转，碰边反弹，停稳后起立恢复站立 |
| 右键 | 回家、刷新余额、打开设置或隐藏 |
| 悬停 | 宠物轻微倾向光标（可在设置关闭） |

设置入口：**插件 → 大肥鱼桌宠 → 配置**，或右键宠物 → 打开设置。可调整显示与提醒、交互动效、尺寸与位置、活跃度、意图动作、动作池、自定义动作与规则，修改即时生效。详细说明见 [配置与数据](#配置与数据)。

## 功能说明

### 事件感知动作

宠物读取 Harness 会话活动，并按 9 类意图选择动作（可配置）：

| Harness 状态 | 默认表现 |
|---|---|
| 编码或操作文件 | 坐在电脑前编码 |
| 思考与推理 | 深度思考 |
| 阅读与检索 | 记笔记 |
| 等待审批或回答 | 左右张望 |
| 用户发消息 | 侧耳倾听 |
| 工具或 Agent 出错 | 惊吓回应 |
| 没有活动 | 待机、转向、随机动作或漫游 |

状态变化带去抖和消退延迟；错误、用户交互等高优先级事件可以抢占当前动画。

### 自主行为与漫游

- 无会话事件时持续自主播放；默认待机 30%、转向 10%、动作 40%、移动 20%
- 行走方向与动画朝向同步；位置按窗口比例保存，缩放后保持相对位置
- 双缓冲视频交叉淡入，减少切换时的空白帧
- 交互动效：光标倾斜、点击弹跳、拖拽挤压与滑行/反弹形变，可整体关闭；支持 `prefers-reduced-motion`
- 日历感知常开：节日/季节动画只在应景时出现，池里没有则回退完整池
- 后台标签暂停视频，同一浏览器只保留一只宠物；拖拽落点会记住，右键「回家」清除

### 自定义触发规则

用事件条件驱动任意内置或自定义动画：支持工具名、工具失败、Agent 出错、回合结束、等待审批等模板，多条件组合，可配置优先级、冷却和保持时间，并支持“试触发”和最近触发状态。规则与内置意图共用同一套优先级仲裁，也支持本地时间与星期条件。

### 账户余额与低余额提醒

开启「显示余额」查看余额，开启「余额提醒」在余额或套餐额度不足时提醒。

- **DeepSeek 账户**（已登录）：走 DSH 账户服务，不需要 API key。
- **套餐 / 订阅**（Kimi Coding、GLM Coding、Codex、Copilot、MiniMax M Plan、小米 MiMo Token Plan 等）：余额区显示“套餐/订阅计费”，额度查询见下一条。
- **套餐额度**：Codex 读本地日志（5h/周）；OpenCode Go 查官方接口（5h/周/月）；GLM Coding 查官方接口（5h/周）；MiniMax M Plan 查官方接口（5h/周）；小米 MiMo Token Plan 查官方接口（按计费周期积分，区分月 / 年窗口）。气泡显示窗口百分比，详情显示进度条与重置倒计时；没有数据时不伪造。只使用官方 baseURL，自定义地址视为不支持。Kimi Coding、Qwen Token Plan、Copilot 等尚未接入额度查询，只显示套餐计费状态。
- **API-key 钱包**（DeepSeek / Moonshot）：key 只在宿主使用，只发往官方余额端点；未知路由不猜。

默认阈值 CNY 5 / USD 1，跌破只提醒一次，充值后复位；套餐周/月/年额度剩余 ≤5% 时提醒一次，5h 窗口不提醒。提醒优先走系统通知，同时保留页内气泡；系统通知不可用时退回提示音 + 标题圆点。余额默认 60 秒刷新，右键可立即刷新，回合结束自动刷新。代理读取 DSH 启动时的 `HTTPS_PROXY` / `HTTP_PROXY` / `ALL_PROXY`，不支持 SOCKS。

### 回合完成提示

回合结束、失败或等待审批/回答时提醒：页面聚焦时出气泡并联动动画；失焦或最小化时走系统通知；系统通知不可用时播放提示音并在标题显示圆点。后台会话也会提示，子代理会话不提示。配置页只有一个「回合提示」开关。

## 动作配置

完整内置动作见[动作展示](#动作展示)。动作选择器跟随 Harness 语言显示名称，支持按分类、英文 ID 或名称搜索；内置与自定义动作都可以加入动作池、绑定意图或用于规则。

## 自定义动作

在设置卡片上传 `.webm` / `.mp4`，或复制到：

```text
$DSH_HOME/whale-pet/actions/
```

推荐规格：

| 项目 | 要求 |
|---|---|
| 画布 | 640×360 |
| 背景 | 透明 |
| 脚底线 | y=330 |
| 单文件上传限制 | 64 MiB |
| 自定义动作总容量 | 512 MiB |
| 动作 ID | 使用文件名，支持中文；同名不覆盖 |

上传后动作进入“自定义”分类，可加入动作池、绑定意图或用于规则。上传前会检查透明通道、画幅、时长和元数据，只提示不阻断。

## 配置与数据

设置保存在 **profile 的 `cordis.patch.yml`** 中 `whale-pet` 条目的 config 下；旧版 `settings.yaml` 只在启动时导入一次。自定义动画在 `$DSH_HOME/whale-pet/actions/`，拖拽落点以 `posX`/`posY` 保存。余额阈值、刷新间隔、API-key 授权等可在 `whale-pet.config.balance` 手改，重启生效。插件不会上传动画、设置或 API Key。

常用环境变量：

| 环境变量 | 用途 |
|---|---|
| `DSH_HOME` | 指定 DSH 数据目录；未设置时使用 DSH 默认目录 |
| `DEEPSEEK_API_KEY` | DeepSeek 钱包余额查询凭据来源之一 |
| `MOONSHOT_API_KEY` | Moonshot 钱包余额查询凭据来源之一 |
| `STEPFUN_API_KEY` | StepFun 钱包余额查询凭据（仅在 profile 手写自定义路由时可达；DSH 无内置 StepFun 路由） |
| `CODEX_HOME` | Codex 本地会话日志目录（用于套餐额度）；默认 `~/.codex` |
| `ZAI_API_KEY` | z.ai（GLM Coding 国际站）套餐额度查询凭据来源之一 |
| `ZAI_CODING_CN_API_KEY` | GLM Coding 国内站（智谱）套餐额度查询凭据来源之一 |
| `OPENCODE_API_KEY` | OpenCode Go 套餐额度查询凭据来源之一 |
| `MINIMAX_API_KEY` | MiniMax M Plan（国际站）套餐额度查询凭据来源之一 |
| `MINIMAX_CN_API_KEY` | MiniMax M Plan（国内站）套餐额度查询凭据来源之一 |
| `XIAOMI_TOKEN_PLAN_CN_API_KEY` | 小米 MiMo Token Plan（CN）额度查询凭据来源之一 |
| `XIAOMI_TOKEN_PLAN_AMS_API_KEY` | 小米 MiMo Token Plan（AMS）额度查询凭据来源之一 |
| `XIAOMI_TOKEN_PLAN_SGP_API_KEY` | 小米 MiMo Token Plan（SGP）额度查询凭据来源之一 |

凭据优先从 DSH 凭据服务读取，其次读同名环境变量。

## 常见问题

<details>
<summary><strong>安装后没有看到宠物</strong></summary>

重新启动 `dsh web`，然后进入 **插件 → 大肥鱼桌宠**，确认“显示宠物”已开启。也可以运行 `dsh --profile web --dump-config`，检查插件是否出现在组合配置中。

</details>

<details>
<summary><strong>宠物被拖出屏幕后找不到了</strong></summary>

把指针移动到宠物消失的屏幕边缘，宠物会露出召回区域。也可以通过插件设置重新显示，或在右键菜单选择“回家”。

</details>

<details>
<summary><strong>余额气泡显示“不支持”或“查询失败”</strong></summary>

套餐/订阅显示“套餐/订阅计费”属正常；API-key 钱包显示“需要授权”说明配置文件里关闭了查询：在 profile 的 `cordis.patch.yml` 设置 `whale-pet.config.balance.allowApiKey: true` 并重启即可（默认已开启）。网络/代理错误请检查 DSH 启动时的 `HTTPS_PROXY` / `HTTP_PROXY` / `ALL_PROXY`，TLS 拦截代理还需 `NODE_EXTRA_CA_CERTS`。

</details>

<details>
<summary><strong>自定义动作播放时背景是黑的</strong></summary>

MP4（H.264）没有透明通道，宠物会显示成黑色方块；请改用带 alpha 的 WebM（VP9 + `yuva420p`）。上传时的提醒也是这个原因。

</details>

<details>
<summary><strong>桌面端右键「打开设置」没反应</strong></summary>

两个平台行为一致：先用官方布局接口切到「插件」页，再点本插件那一行的「配置」，
直接打开配置页；当前停在别的插件页时会先返回列表。都找不到才弹提示。
旧版（0.1.x）仍走"设置 → 插件"的老路径。

</details>

<details>
<summary><strong>同时开了多个 DSH 标签页，为什么只有一只有宠物</strong></summary>

插件用 `localStorage` 心跳做单实例：只有持有心跳的标签渲染宠物，其它标签待命（设置卡仍可用）。关闭或刷新主标签后，另一个标签会在几秒内自动接替。浏览器禁用 `localStorage`（如部分隐私模式）时无法协调：每个标签都会显示宠物，也不会有主从接替。

</details>

## 社区项目

以下桌面项目的代码已并入本仓库的 [`desktop/`](desktop/README.md)，由社区成员 [@78percent](https://github.com/78percent) 主导维护；Windows 构建与发布仍在其[桌面仓库](https://github.com/78percent/dsh-whale-pet-desktop)进行。它不是 DeepSeek 官方项目，也不是本项目的官方桌面端；主仓不对其发布物作兼容性、安全性或持续维护承诺，请自行评估风险。问题请到[对应项目仓库](https://github.com/78percent/dsh-whale-pet-desktop/issues)反馈。

- [dsh-whale-pet-desktop](https://github.com/78percent/dsh-whale-pet-desktop) — 基于本项目的 Windows x64 桌面版（Electron，社区预览版），与 README 安装说明中的 DSH Desktop 无关。可在不打开 DSH 时常驻桌面，并接入 Codex、Claude Code 与 DeepSeek Harness（DSH 来源需额外安装桥接插件并保持本机 DSH 页面连接）。

## 资源来源与许可

- 本项目原创代码使用 [MIT License](https://github.com/luweiyabo/dsh-whale-pet/blob/main/LICENSE)
- [`assets/thumb/`](https://github.com/luweiyabo/dsh-whale-pet/tree/main/assets/thumb) 中的大部分动画资源来自 [PC2005-cloud/dsh-pet](https://github.com/PC2005-cloud/dsh-pet)，不属于本项目的 MIT 代码授权
- 素材授权速查（含「禁止商业使用」摘要与再分发要求）见 [ASSET-LICENSE.md](https://github.com/luweiyabo/dsh-whale-pet/blob/main/ASSET-LICENSE.md)，完整条款与来源署名见 [第三方资源许可说明](https://github.com/luweiyabo/dsh-whale-pet/blob/main/THIRD_PARTY_ASSETS.md)
- 上游目前允许这些动画资源用于开源项目，但禁止商业使用；使用、再分发或改编前请阅读 [第三方资源许可说明](https://github.com/luweiyabo/dsh-whale-pet/blob/main/THIRD_PARTY_ASSETS.md) 并核对上游最新条款
- 因 npm 包同时包含 MIT 代码和受单独条款约束的媒体资源，包的许可字段为 `SEE LICENSE IN LICENSE` 而非单纯的 `MIT`；根目录 [LICENSE](https://github.com/luweiyabo/dsh-whale-pet/blob/main/LICENSE)（标准 MIT）仅覆盖原创代码，媒体资源条款见随包分发的 [第三方资源许可说明](https://github.com/luweiyabo/dsh-whale-pet/blob/main/THIRD_PARTY_ASSETS.md)，不能把整个 npm 包视为纯 MIT 授权

本项目与 DeepSeek 官方无隶属关系，是面向 DeepSeek Harness 的社区开源插件。

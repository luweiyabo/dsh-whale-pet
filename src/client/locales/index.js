// DSH 内置的 8 种语言词典。
// 每个 JSON：{ strings, animNames?, specialDescriptions?, animDescTemplate? }。
// zh/en 的动作名/描述由动画目录（animations.js）提供；其余语言用 animNames +
// animDescTemplate，specialDescriptions 覆盖模板不适用的少数条目。
// 新增/修改文案只需要改 JSON；键集合由 test/i18n.test.js 强制对齐。
import de from './de.json';
import en from './en.json';
import es from './es.json';
import fr from './fr.json';
import ja from './ja.json';
import pt from './pt.json';
import ru from './ru.json';
import zh from './zh.json';

export default { zh, en, de, es, fr, ja, pt, ru };

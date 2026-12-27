import type { ComponentProps } from 'react';
import AiModulesPanel from './AiModulesPanel';
import SemanticSearch from './SemanticSearch';

type Props =
  | ({ screen: 'modules' } & ComponentProps<typeof AiModulesPanel>)
  | ({ screen: 'semantic' } & ComponentProps<typeof SemanticSearch>);

export default function AiFeatureEntry(props: Props) {
  return props.screen === 'semantic'
    ? <SemanticSearch {...props} />
    : <AiModulesPanel {...props} />;
}

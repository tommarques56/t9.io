// The production icon, as GitHub shows the T9.io app, whatever this build's channel.
import appIconUrl from "../../../../assets/prod/t9-black-web-apple-touch-180.png";

export function T9AppIcon(props: { readonly className?: string }) {
  return <img src={appIconUrl} alt="" className={props.className} />;
}

import { useEffect, useState, type ReactNode } from "react";
import { Image, View } from "nitro-ui-renderer";
import welcomeDark from "../../../../mobile/assets/splash/welcome-dark.png";
import welcomeLight from "../../../../mobile/assets/splash/welcome-light.png";

type Scheme = "light" | "dark";

export function WelcomeIntro({
  width,
  scheme,
  children,
}: {
  width: number;
  scheme: Scheme;
  children: ReactNode;
}) {
  const [image, setImage] = useState<Awaited<ReturnType<typeof welcomeDark.loadImage>> | null>(
    null,
  );
  const unit = width / 640;
  useEffect(() => {
    let active = true;
    const source = scheme === "dark" ? welcomeDark : welcomeLight;
    void source.loadImage().then(
      (loaded) => {
        if (active) setImage(loaded);
      },
      () => {
        if (active) setImage(null);
      },
    );
    return () => {
      active = false;
    };
  }, [scheme]);
  return (
    <>
      <View layout={{ width, height: 380 * unit, overflow: "hidden" }}>
        {image === null ? null : (
          <Image image={image} resizeMode="cover" layout={{ width, height: 380 * unit }} />
        )}
      </View>
      <View
        layout={{
          width: "100%",
          maxWidth: 432,
          marginTop: 16,
          alignItems: "center",
          paddingLeft: 24,
          paddingRight: 24,
        }}
      >
        {children}
      </View>
    </>
  );
}

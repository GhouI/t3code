import { useAtomValue } from "@effect/atom-react";
import { hasRelayRoute, isGitHubSignInRequiredError } from "@t3tools/client-runtime/connection";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import * as Cause from "effect/Cause";
import { msg } from "gt-i18n";
import { useEffect, useRef, useState } from "react";
import { useNavigation, useRoute } from "nitro-ui-navigation";
import type { StackNavigationProp } from "nitro-ui-navigation";
import { Text, TextInput, View } from "nitro-ui-renderer";

import { m as mNow, useMessages } from "../../i18n/messages.ts";
import { t3Platform } from "../../platform/native.ts";
import type { SettingsRoutes } from "../../routes.ts";
import { cloudAccountAtom, cloudAccountLoadedAtom } from "../../state/cloud.ts";
import {
  connectPairingUrl,
  environmentPresentations,
  requiresGitHubSignIn,
} from "../../state/environments.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import { Button } from "../../ui/Button.tsx";
import { GroupedRow, GroupedSection } from "../../ui/Grouped.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { NavigationBar } from "../../ui/NavigationBar.tsx";
import { Pressable } from "../../ui/Pressable.tsx";
import { cameraPermission, QrScanner, requestCameraPermission } from "../../ui/QrScanner.tsx";
import { ScrollPage } from "../../ui/ScrollPage.tsx";
import { useTheme } from "../../ui/theme.ts";
import { dismissKeyboard, showAlert } from "../../ui/uikit.ts";
import { CloudEnvironmentRows } from "./EnvironmentRows.tsx";
import { GitHubSignInPanel } from "./GitHubSignInPanel.tsx";
import {
  buildPairingUrl,
  extractPairingUrlFromQrPayload,
  pairingHostUrl,
  parsePairingUrl,
} from "./pairing.ts";
import { openAccount } from "./T3ConnectProfilePage.tsx";

const SCAN_CARD_HEIGHT = 250;
const SCAN_RETICLE_SIZE = 150;
const SCAN_RETICLE_TOP = 36;
const SCAN_RETICLE_RADIUS = 28;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** apps/mobile's Add Environment page: scan a pairing QR code, or enter the address and code. */
export function AddEnvironmentScreen() {
  const theme = useTheme();
  const m = useMessages();
  const navigation = useNavigation<StackNavigationProp<SettingsRoutes>>();
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  // A pairing link (`t3nitro://connections/new?pairingUrl=…`) fills the form; it never connects.
  const linkedPairingUrl =
    (useRoute().params as SettingsRoutes["AddEnvironment"])?.pairingUrl ?? "";
  const [prefilledFrom, setPrefilledFrom] = useState(linkedPairingUrl);
  const [host, setHost] = useState(() => parsePairingUrl(linkedPairingUrl).host);
  const [code, setCode] = useState(() => parsePairingUrl(linkedPairingUrl).code);
  // Remounts the uncontrolled fields when a scan or a pasted link fills them.
  const [fieldsKey, setFieldsKey] = useState(0);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Set while the host asks for GitHub sign-in instead of a pairing code.
  const [githubSignInHost, setGithubSignInHost] = useState<string | null>(null);
  const [cameraGranted, setCameraGranted] = useState(() => cameraPermission() === "granted");
  // A good scan parks the camera so it can't re-read the code over later edits.
  const [scanComplete, setScanComplete] = useState(false);
  const connectDisabled = connecting || githubSignInHost !== null || host.trim() === "";

  const fill = (next: { readonly host: string; readonly code: string }) => {
    setHost(next.host);
    setCode(next.code);
    setFieldsKey((key) => key + 1);
  };
  // A second link over the open form replaces its params; refill from it.
  if (linkedPairingUrl !== prefilledFrom) {
    setPrefilledFrom(linkedPairingUrl);
    if (linkedPairingUrl !== "") {
      fill(parsePairingUrl(linkedPairingUrl));
      setError(null);
    }
  }

  const onHostChange = (value: string) => {
    // Split a pasted link only: refilling remounts the fields, which would end typing mid-link.
    const pasted = value.length - host.length > 1;
    const pairing = parsePairingUrl(value);
    if (pasted && pairing.code) fill(pairing);
    else setHost(value);
    setError(null);
  };

  const scanPress = async () => {
    if (await requestCameraPermission()) {
      setCameraGranted(true);
      setScanComplete(false);
      return;
    }
    if (cameraPermission() === "undetermined") return;
    const choice = await showAlert(
      mNow(msg("Camera access needed")),
      mNow(msg("Camera access was denied for this app. Open Settings to enable it.")),
      [{ title: mNow(msg("Cancel")), style: "cancel" }, { title: mNow(msg("Open Settings")) }],
    );
    if (choice === 1) t3Platform().openAppSettings();
  };

  const onScan = (data: string) => {
    if (scanComplete) return;
    try {
      fill(parsePairingUrl(extractPairingUrlFromQrPayload(data)));
      setGithubSignInHost(null);
      setScanComplete(true);
      setError(null);
    } catch (scanError) {
      setScanComplete(true);
      void showAlert(
        mNow(msg("Invalid QR code")),
        scanError instanceof Error
          ? scanError.message
          : mNow(msg("Scanned QR code was not recognized.")),
      ).then(() => setScanComplete(false));
    }
  };

  const pair = async (pairingUrl: string) => {
    const result = await runAtomCommand(appAtomRegistry, connectPairingUrl, pairingUrl);
    if (result._tag === "Success" && mountedRef.current && navigation.isFocused()) {
      navigation.goBack();
    }
    return result._tag === "Success" ? null : Cause.squash(result.cause);
  };

  const connect = async () => {
    if (code.trim() === "") {
      const target = pairingHostUrl(host);
      const checked = await runAtomCommand(appAtomRegistry, requiresGitHubSignIn, {
        host: target,
      });
      if (checked._tag === "Success" && checked.value) return target;
    }
    const pairingUrl = buildPairingUrl(host, code);
    const failure = await pair(pairingUrl);
    if (failure === null) return null;
    if (isGitHubSignInRequiredError(failure)) {
      return pairingHostUrl(parsePairingUrl(pairingUrl).host);
    }
    if (mountedRef.current) setError(errorText(failure));
    return null;
  };

  const submit = () => {
    if (connectDisabled) return;
    dismissKeyboard();
    setConnecting(true);
    setError(null);
    void connect().then((githubHost) => {
      if (!mountedRef.current) return;
      setConnecting(false);
      if (githubHost !== null) setGithubSignInHost(githubHost);
    });
  };

  // The credential is a one-time pairing code, redeemed like one.
  const redeemGitHubSignIn = async (target: string, credential: string) => {
    const failure = await pair(buildPairingUrl(target, credential));
    return failure === null ? null : errorText(failure);
  };

  const cameraActive = cameraGranted && !scanComplete;
  const light = theme.appearance === "light";
  const overlay = light ? "rgba(0, 0, 0, 0.7)" : "rgba(255, 255, 255, 0.8)";

  return (
    <View layout={{ flex: 1 }}>
      <NavigationBar
        itemStyle="standard"
        actions={{
          items: [
            {
              id: "add",
              title: connecting
                ? m(msg({ context: "connection status" })`Connecting`)
                : m(msg("Add environment")),
              systemImage: "checkmark",
            },
          ],
          onSelect: submit,
        }}
      />
      <ScrollPage
        gap={26}
        paddingTop={4}
        paddingBottom={24}
        paddingHorizontal={16}
        background={theme.screen}
      >
        <Pressable
          key="scan"
          onPress={cameraActive ? () => undefined : () => void scanPress()}
          layout={{ height: SCAN_CARD_HEIGHT, overflow: "hidden" }}
          style={{ background: light ? "#e4e4e7" : "#1a1a1a", cornerRadius: 26 }}
        >
          {cameraActive ? (
            <QrScanner
              active
              onScan={onScan}
              layout={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
            />
          ) : null}
          <View
            layout={{
              position: "absolute",
              top: SCAN_RETICLE_TOP,
              left: 0,
              right: 0,
              alignItems: "center",
              gap: 14,
            }}
          >
            <View
              layout={{
                width: SCAN_RETICLE_SIZE,
                height: SCAN_RETICLE_SIZE,
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                borderWidth: 3,
              }}
              style={{ borderColor: overlay, cornerRadius: SCAN_RETICLE_RADIUS }}
            >
              {cameraActive ? null : (
                <>
                  <Icon name="qrcode.viewfinder" size={44} color={overlay} />
                  <Text fontSize={14} fontWeight="medium" color={overlay}>
                    {m(msg("Tap to scan"))}
                  </Text>
                </>
              )}
            </View>
            <Text fontSize={14} color={overlay} numberOfLines={0}>
              {m(msg`Scan the code from ${{ command: "t3 pair" }} or desktop Connections settings`)}
            </Text>
          </View>
        </Pressable>

        {githubSignInHost !== null ? (
          <View key="github" layout={{ gap: 12 }}>
            <Text
              fontSize={14}
              lineHeight={20}
              color={theme.secondary}
              numberOfLines={0}
              layout={{ paddingLeft: 16, paddingRight: 16 }}
            >
              {m(
                msg`${{ host: githubSignInHost }} only lets in GitHub accounts its owner allowed. Sign in with GitHub to add it.`,
              )}
            </Text>
            <GitHubSignInPanel
              host={githubSignInHost}
              redeem={(credential) => redeemGitHubSignIn(githubSignInHost, credential)}
            />
            <Button
              label={m(
                msg({ context: "button, leaves GitHub sign-in for the pairing form" })`Back`,
              )}
              tone="text"
              compact
              onPress={() => setGithubSignInHost(null)}
            />
          </View>
        ) : (
          <View key="enter" layout={{ gap: 8 }}>
            <Text
              fontSize={14}
              fontWeight="medium"
              color={theme.secondary}
              layout={{ paddingLeft: 16 }}
            >
              {m(msg("Or enter it"))}
            </Text>
            <View
              layout={{ overflow: "hidden", borderWidth: 1 }}
              style={{
                background: theme.groupedCard,
                borderColor: error === null ? theme.screenClear : theme.danger,
                cornerRadius: 26,
              }}
            >
              <PairingInputRow
                key={`host:${fieldsKey}`}
                label={m(msg("Address"))}
                placeholder="192.168.1.100:3773"
                defaultValue={host}
                onChange={onHostChange}
              />
              <View
                layout={{ height: 1, marginLeft: 16 }}
                style={{ background: theme.separator }}
              />
              <PairingInputRow
                key={`code:${fieldsKey}`}
                label={m(msg({ context: "pairing code field" })`Code`)}
                placeholder={m(msg("Pairing code"))}
                defaultValue={code}
                onChange={(value) => {
                  setCode(value);
                  setError(null);
                }}
              />
            </View>
            <Text
              fontSize={14}
              lineHeight={20}
              color={error === null ? theme.secondary : theme.danger}
              numberOfLines={0}
              layout={{ paddingLeft: 16, paddingRight: 16 }}
            >
              {error ??
                m(
                  msg(
                    "For machines on your local network or tailnet. The machine keeps its own provider credentials.",
                  ),
                )}
            </Text>
          </View>
        )}

        <T3ConnectSection key="connect" />
      </ScrollPage>
    </View>
  );
}

function PairingInputRow(props: {
  readonly label: string;
  readonly placeholder: string;
  readonly defaultValue: string;
  readonly onChange: (value: string) => void;
}) {
  const theme = useTheme();
  return (
    <View
      layout={{
        minHeight: 48,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingLeft: 16,
        paddingRight: 16,
      }}
    >
      <Text fontSize={16} color={theme.secondary} layout={{ width: 80 }}>
        {props.label}
      </Text>
      <TextInput
        defaultValue={props.defaultValue}
        placeholder={props.placeholder}
        onTextChanged={(change) => props.onChange(change.text)}
        layout={{ flex: 1, height: 48 }}
      />
    </View>
  );
}

/** "Or use the managed relay": the account's linked machines, or sign-in. */
function T3ConnectSection() {
  const theme = useTheme();
  const m = useMessages();
  const signedIn = useAtomValue(cloudAccountAtom) !== null;
  const loaded = useAtomValue(cloudAccountLoadedAtom);
  const presentations = useAtomValue(environmentPresentations.presentationsAtom);
  const cloud = [...presentations.values()].filter((presentation) =>
    hasRelayRoute(presentation.entry),
  );
  return (
    <View layout={{ gap: 8 }}>
      <Text fontSize={14} fontWeight="medium" color={theme.secondary} layout={{ paddingLeft: 16 }}>
        {m(msg("Or use the managed relay"))}
      </Text>
      {signedIn ? (
        <CloudEnvironmentRows connected={cloud} showHeader={false} />
      ) : (
        <GroupedSection>
          <GroupedRow
            title={m(msg`Sign in to ${{ product: "T3 Connect" }}`)}
            subtitle={m(msg("Reach your machines from anywhere, no network setup."))}
            {...(loaded ? { onPress: openAccount, chevron: true } : { tint: theme.tertiary })}
          />
        </GroupedSection>
      )}
    </View>
  );
}

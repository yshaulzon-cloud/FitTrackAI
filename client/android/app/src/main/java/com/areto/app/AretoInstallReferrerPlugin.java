package com.areto.app;

import com.android.installreferrer.api.InstallReferrerClient;
import com.android.installreferrer.api.InstallReferrerStateListener;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// Where Google Play says this install came from. A friend's invite link
// (details?id=com.areto.app&referrer=invite%3DCODE) arrives here as "invite=CODE";
// the web side reads the code out of it (src/lib/invite.mjs).
@CapacitorPlugin(name = "AretoInstallReferrer")
public class AretoInstallReferrerPlugin extends Plugin {

    @PluginMethod
    public void getReferrer(final PluginCall call) {
        final InstallReferrerClient client = InstallReferrerClient.newBuilder(getContext()).build();
        try {
            client.startConnection(new InstallReferrerStateListener() {
                private boolean answered = false;

                @Override
                public void onInstallReferrerSetupFinished(int responseCode) {
                    if (answered) return;
                    answered = true;
                    try {
                        if (responseCode == InstallReferrerClient.InstallReferrerResponse.OK) {
                            answer(call, client.getInstallReferrer().getInstallReferrer());
                        } else if (responseCode == InstallReferrerClient.InstallReferrerResponse.FEATURE_NOT_SUPPORTED) {
                            answer(call, ""); // an old Play Store: it will never know, so do not ask again
                        } else {
                            call.reject("Install referrer unavailable: " + responseCode);
                        }
                    } catch (Exception e) {
                        call.reject("Install referrer failed: " + e.getMessage());
                    } finally {
                        client.endConnection();
                    }
                }

                @Override
                public void onInstallReferrerServiceDisconnected() {
                    if (answered) return;
                    answered = true;
                    call.reject("Install referrer disconnected");
                }
            });
        } catch (Exception e) {
            call.reject("Install referrer failed: " + e.getMessage());
        }
    }

    private void answer(PluginCall call, String referrer) {
        JSObject out = new JSObject();
        out.put("referrer", referrer);
        call.resolve(out);
    }
}

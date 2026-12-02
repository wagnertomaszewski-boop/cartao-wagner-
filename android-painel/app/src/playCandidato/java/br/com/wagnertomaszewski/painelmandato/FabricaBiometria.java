package br.com.wagnertomaszewski.painelmandato;

import android.app.Activity;
import android.webkit.WebView;
import android.widget.FrameLayout;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewFeature;

final class FabricaBiometria {
    static ProtecaoLocal criar(Activity activity, WebView web, FrameLayout root) {
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_AUTHENTICATION)) {
            WebSettingsCompat.setWebAuthenticationSupport(
                web.getSettings(), WebSettingsCompat.WEB_AUTHENTICATION_SUPPORT_FOR_APP);
        }
        return new BiometriaPainel(activity, web, root);
    }
}

package com.pairmodoro

import android.app.Activity
import android.os.Bundle
import androidx.browser.customtabs.CustomTabsCallback
import androidx.browser.customtabs.CustomTabsClient
import androidx.browser.customtabs.CustomTabsSession
import androidx.browser.trusted.TrustedWebActivityIntentBuilder
import com.google.androidbrowserhelper.trusted.LauncherActivity as TwaLauncherActivity
import com.google.androidbrowserhelper.trusted.SessionStore
import com.google.androidbrowserhelper.trusted.SharedPreferencesTokenStore
import com.google.androidbrowserhelper.trusted.TwaLauncher
import com.google.androidbrowserhelper.trusted.splashscreens.SplashScreenStrategy
import com.pairmodoro.widget.WidgetSync

/** Abre o site em tela cheia no Chrome e fecha. O resto está no AndroidManifest.xml. */
class LauncherActivity : TwaLauncherActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Também é aqui que chega o toque no widget.
        WidgetSync.refresh(applicationContext)
    }

    override fun getCustomTabsCallback(): CustomTabsCallback {
        val context = applicationContext
        return RoomChannel(RoomStore(context)) { WidgetSync.refresh(context) }
    }

    override fun createTwaLauncher(): TwaLauncher = RoomTwaLauncher(this)
}

/**
 * Entrega a sessão do Chrome ao [RoomChannel]. A biblioteca não a expõe, mas a passa a quem
 * desenha a tela de abertura, logo antes de abrir o site: é ali que ela é apanhada.
 */
private class RoomTwaLauncher(activity: Activity) :
    TwaLauncher(activity, null, SessionStore.makeSessionId(activity.taskId), SharedPreferencesTokenStore(activity)) {

    private val appContext = activity.applicationContext

    override fun launch(
        builder: TrustedWebActivityIntentBuilder,
        callback: CustomTabsCallback?,
        splash: SplashScreenStrategy?,
        onLaunched: Runnable?,
        fallback: FallbackStrategy?,
    ) {
        val watcher = object : SplashScreenStrategy {
            override fun onTwaLaunchInitiated(provider: String, builder: TrustedWebActivityIntentBuilder) {
                // Sem este aquecimento, o Chrome recusa o canal de mensagens. A biblioteca só o faz
                // nos Chromes antigos.
                CustomTabsClient.connectAndInitialize(appContext, provider)
                splash?.onTwaLaunchInitiated(provider, builder)
            }

            override fun configureTwaBuilder(
                builder: TrustedWebActivityIntentBuilder,
                session: CustomTabsSession,
                onReady: Runnable,
            ) {
                (callback as? RoomChannel)?.session = session
                if (splash != null) splash.configureTwaBuilder(builder, session, onReady) else onReady.run()
            }
        }
        super.launch(builder, callback, watcher, onLaunched, fallback)
    }
}

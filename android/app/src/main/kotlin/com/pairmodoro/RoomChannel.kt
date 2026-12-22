package com.pairmodoro

import android.net.Uri
import android.os.Bundle
import androidx.browser.customtabs.CustomTabsSession
import androidx.core.net.toUri
import com.google.androidbrowserhelper.trusted.QualityEnforcer

/**
 * O canal por onde a página conta em que sala a pessoa está
 * (https://developer.chrome.com/docs/android/post-message-twa).
 *
 * A cada página carregada, o app pede um canal ao Chrome e manda a primeira mensagem. Ela leva a
 * porta por onde a página responde. O Chrome só abre o canal se o `assetlinks.json` do site
 * autorizar este app com `use_as_origin`.
 */
class RoomChannel(private val store: RoomStore) : QualityEnforcer() {
    /** A sessão da aba aberta. Quem preenche é o [RoomTwaLauncher], antes de abrir o site. */
    @Volatile
    var session: CustomTabsSession? = null

    override fun onNavigationEvent(navigationEvent: Int, extras: Bundle?) {
        if (navigationEvent == NAVIGATION_FINISHED) {
            session?.requestPostMessageChannel(SITE, SITE, Bundle())
        }
    }

    override fun onMessageChannelReady(extras: Bundle?) {
        // O texto não importa: a página só quer a porta que vai junto.
        session?.postMessage("hello", null)
    }

    override fun onPostMessage(message: String, extras: Bundle?) {
        RoomNote.parse(message)?.let(store::apply)
    }

    private companion object {
        val SITE: Uri = "https://pairmodoro.com".toUri()
    }
}

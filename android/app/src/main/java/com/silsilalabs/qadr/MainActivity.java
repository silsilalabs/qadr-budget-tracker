package com.silsilalabs.qadr;

import android.content.Intent;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.silsilalabs.qadr.sms.QadrSmsPlugin;
import com.silsilalabs.qadr.sms.SmsNotificationHelper;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(QadrSmsPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        SmsNotificationHelper.INSTANCE.ensureChannels(this);
        QadrSmsPlugin.Companion.handleIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        QadrSmsPlugin.Companion.handleIntent(intent);
    }
}

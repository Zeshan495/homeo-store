package com.homeostore.app;

import android.content.Context;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Prints an HTML document (the invoice) through Android's PrintManager.
 * The system print dialog also offers "Save as PDF".
 * JS: Capacitor.Plugins.HomeoPrint.print({ html: "<!doctype html>...", jobName: "INV-000001", thermal: false })
 */
@CapacitorPlugin(name = "HomeoPrint")
public class HomeoPrintPlugin extends Plugin {

    // Keep a strong reference until printing has been handed to the PrintManager,
    // otherwise the off-screen WebView can be garbage-collected mid-layout.
    private WebView printWebView;

    @PluginMethod
    public void print(final PluginCall call) {
        final String html = call.getString("html");
        if (html == null || html.isEmpty()) {
            call.reject("Missing html");
            return;
        }
        final String jobName = call.getString("jobName", "HomeoStore invoice");
        final boolean thermal = Boolean.TRUE.equals(call.getBoolean("thermal", false));

        getActivity().runOnUiThread(() -> {
            try {
                final WebView wv = new WebView(getActivity());
                wv.getSettings().setJavaScriptEnabled(false);
                wv.getSettings().setAllowFileAccess(false);
                wv.getSettings().setAllowContentAccess(false);
                wv.setWebViewClient(new WebViewClient() {
                    private boolean done = false;

                    @Override
                    public void onPageFinished(WebView view, String url) {
                        if (done) return;
                        done = true;
                        try {
                            PrintManager pm = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                            PrintDocumentAdapter adapter = view.createPrintDocumentAdapter(jobName);
                            PrintAttributes.Builder attrs = new PrintAttributes.Builder();
                            if (thermal) {
                                // 80 mm roll, height ~ 297 mm (printers cut where content ends).
                                attrs.setMediaSize(new PrintAttributes.MediaSize("HS_80MM", "80 mm receipt", 3150, 11690));
                                attrs.setMinMargins(PrintAttributes.Margins.NO_MARGINS);
                            } else {
                                attrs.setMediaSize(PrintAttributes.MediaSize.ISO_A4);
                            }
                            pm.print(jobName, adapter, attrs.build());
                            JSObject ret = new JSObject();
                            ret.put("started", true);
                            call.resolve(ret);
                        } catch (Exception e) {
                            call.reject("Printing failed: " + e.getMessage(), e);
                        } finally {
                            printWebView = null;
                        }
                    }
                });
                printWebView = wv;
                wv.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
            } catch (Exception e) {
                printWebView = null;
                call.reject("Printing failed: " + e.getMessage(), e);
            }
        });
    }
}

package ch.zerogen.zerostock;

import android.app.AlertDialog;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.SystemClock;
import android.provider.Settings;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyInfo;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;

// Ordinary warehouse/Track proofs bind the verified server token and request.
// The dedicated first-admin confirmation is local protection, not remote attestation.
@CapacitorPlugin(name = "TrackProductionDevice")
public final class TrackProductionDevicePlugin extends Plugin {
    private static String b64(byte[] bytes){
        return Base64.encodeToString(bytes,Base64.URL_SAFE|Base64.NO_WRAP|Base64.NO_PADDING);
    }
    private static String hex(byte[] bytes){
        StringBuilder out=new StringBuilder(bytes.length*2);
        for(byte value:bytes)out.append(String.format(Locale.ROOT,"%02x",value&0xff));
        return out.toString();
    }
    private String requireInstalled() throws Exception {
        if(Build.VERSION.SDK_INT<28)throw new SecurityException();
        String pkg=getContext().getPackageName();
        PackageInfo info=getContext().getPackageManager().getPackageInfo(pkg,PackageManager.GET_SIGNING_CERTIFICATES);
        if(info.signingInfo==null||info.signingInfo.hasMultipleSigners())throw new SecurityException();
        android.content.pm.Signature[] signers=info.signingInfo.getApkContentsSigners();
        if(signers==null||signers.length!=1)throw new SecurityException();
        String digest=hex(MessageDigest.getInstance("SHA-256").digest(signers[0].toByteArray()));
        ProductionNativeDevicePolicy.requireInstalled(pkg,new String[]{digest});
        return digest;
    }
    private synchronized KeyStore.PrivateKeyEntry entry(boolean create) throws Exception {
        requireInstalled();
        String alias=ProductionAdminProofPolicy.KEY_ALIAS;
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");store.load(null);
        if(!store.containsAlias(alias)&&create){
            KeyPairGenerator generator=KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC,"AndroidKeyStore");
            generator.initialize(new KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_SIGN)
                .setAlgorithmParameterSpec(new ECGenParameterSpec("secp256r1"))
                .setDigests(KeyProperties.DIGEST_SHA256).build());
            generator.generateKeyPair();
        }
        KeyStore.Entry key=store.getEntry(alias,null);
        if(!(key instanceof KeyStore.PrivateKeyEntry))throw new SecurityException();
        KeyStore.PrivateKeyEntry entry=(KeyStore.PrivateKeyEntry)key;
        KeyInfo hardware=KeyFactory.getInstance(entry.getPrivateKey().getAlgorithm(),"AndroidKeyStore").getKeySpec(entry.getPrivateKey(),KeyInfo.class);
        if(!hardware.isInsideSecureHardware())throw new SecurityException();
        return entry;
    }
    @PluginMethod public void publicIdentity(PluginCall call){
        try{
            byte[] key=entry(true).getCertificate().getPublicKey().getEncoded();
            JSObject output=new JSObject();output.put("deviceLabel",Build.MODEL);output.put("deviceId",b64(MessageDigest.getInstance("SHA-256").digest(key)));output.put("publicKey",b64(key));
            call.resolve(output);
        }catch(Exception ignored){call.reject("Produktiver Geräteschlüssel nicht verfügbar.");}
    }
    @PluginMethod public void sign(PluginCall call){
        try{
            requireInstalled();String payload=call.getString("payload","");
            if(payload==null||payload.length()>665600)throw new SecurityException();
            byte[] bytes=payload.getBytes(StandardCharsets.UTF_8);
            if(bytes.length>665600)throw new SecurityException();
            JSONArray envelope=new JSONArray(payload);
            if(envelope.length()!=5)throw new SecurityException();
            for(int i=0;i<5;i++)if(!(envelope.get(i) instanceof String))throw new SecurityException();
            ProductionNativeDevicePolicy.requireMessage(envelope.getString(0),envelope.getString(1),envelope.getString(2),envelope.getString(3),envelope.getString(4),bytes.length);
            KeyStore.PrivateKeyEntry identity=entry(false);
            Signature signer=Signature.getInstance("SHA256withECDSA");signer.initSign(identity.getPrivateKey());signer.update(bytes);
            JSObject output=new JSObject();output.put("signature",b64(signer.sign()));call.resolve(output);
        }catch(Exception ignored){call.reject("Produktive Gerätesignatur nicht verfügbar.");}
    }
    private final AtomicBoolean ownerDialogOpen=new AtomicBoolean(false);
    private byte[] ownerPayload(String project,String uid,String signedInUid,String deviceId,String nonce,long issued,long expires,KeyStore.PrivateKeyEntry identity) throws Exception {
        String observed=b64(MessageDigest.getInstance("SHA-256").digest(identity.getCertificate().getPublicKey().getEncoded()));
        return ProductionAdminProofPolicy.payload(getContext().getPackageName(),new String[]{requireInstalled()},project,uid,signedInUid,deviceId,observed,nonce,issued,expires,System.currentTimeMillis());
    }
    @PluginMethod public void confirmAndSign(PluginCall call){
        if(!ownerDialogOpen.compareAndSet(false,true)){call.reject("Erstfreigabe bereits geöffnet.");return;}
        final AtomicBoolean settled=new AtomicBoolean(false);
        final Runnable reject=()->{if(settled.compareAndSet(false,true)){ownerDialogOpen.set(false);call.reject("Erstfreigabe nicht bestätigt.");}};
        try{
            if(!ProductionAdminProofPolicy.PACKAGE.equals(call.getString("appPackage")))throw new SecurityException();
            final String project=call.getString("project"),uid=call.getString("uid"),signedInUid=call.getString("signedInUid"),deviceId=call.getString("deviceId"),nonce=call.getString("nonce");
            final Long issued=call.getLong("issuedAt"),expires=call.getLong("expiresAt");
            if(issued==null||expires==null)throw new SecurityException();
            final byte[] payload=ownerPayload(project,uid,signedInUid,deviceId,nonce,issued,expires,entry(false));
            if(getActivity()==null)throw new SecurityException();
            getActivity().runOnUiThread(()->{
                try{
                    if(getActivity().isFinishing()||getActivity().isDestroyed())throw new SecurityException();
                    AlertDialog dialog=new AlertDialog.Builder(getActivity()).setTitle("ZeroStock – Erstfreigabe")
                        .setMessage("Erstelle nur dann einen Gerätenachweis, wenn du den ersten Administrator selbst einrichten möchtest. Der Nachweis vergibt noch keine Berechtigungen.\n\nKonto-ID: "+uid+"\nGerät: "+deviceId.substring(0,8))
                        .setNegativeButton("Abbrechen",(d,w)->reject.run())
                        .setPositiveButton("Nachweis bestätigen",(d,w)->{
                            if(settled.get())return;
                            try{
                                KeyStore.PrivateKeyEntry identity=entry(false);
                                byte[] fresh=ownerPayload(project,uid,signedInUid,deviceId,nonce,issued,expires,identity);
                                if(!MessageDigest.isEqual(payload,fresh))throw new SecurityException();
                                Signature signer=Signature.getInstance("SHA256withECDSA");signer.initSign(identity.getPrivateKey());signer.update(fresh);
                                JSObject result=new JSObject();result.put("signature",b64(signer.sign()));result.put("publicKey",b64(identity.getCertificate().getPublicKey().getEncoded()));
                                if(settled.compareAndSet(false,true)){ownerDialogOpen.set(false);call.resolve(result);}
                            }catch(Exception ignored){reject.run();}
                        }).create();
                    dialog.setOnCancelListener(d->reject.run());dialog.setOnDismissListener(d->reject.run());dialog.show();
                }catch(Exception ignored){reject.run();}
            });
        }catch(Exception ignored){reject.run();}
    }
    @PluginMethod public void clock(PluginCall call){
        try{requireInstalled();JSObject output=new JSObject();output.put("elapsed",SystemClock.elapsedRealtime());output.put("boot",Settings.Global.getInt(getContext().getContentResolver(),Settings.Global.BOOT_COUNT,-1));call.resolve(output);}
        catch(Exception ignored){call.reject("Produktive Gerätezeit nicht verfügbar.");}
    }
}

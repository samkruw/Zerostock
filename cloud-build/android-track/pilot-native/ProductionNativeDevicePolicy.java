package ch.zerogen.zerostock;

/** Pure validation shared by the native-only production identity adapter. */
final class ProductionNativeDevicePolicy {
    static void requireInstalled(String pkg,String[] certs){
        if(!ProductionAdminProofPolicy.PACKAGE.equals(pkg)||certs==null||certs.length!=1||!ProductionAdminProofPolicy.CERT.equals(certs[0]))throw new SecurityException();
    }
    static void requireMessage(String domain,String project,String uid,String token,String message,int bytes){
        boolean track="zerostock.track.pilot.v1".equals(domain),approval="zerostock.device-approval.v1".equals(domain);
        if(!(track||approval)||!ProductionAdminProofPolicy.PROJECT.equals(project)||uid==null||!uid.matches("[A-Za-z0-9_-]{1,128}")||
            token==null||token.isEmpty()||token.length()>16000||token.matches("(?s).*\\s.*")||message==null||message.isEmpty()||bytes<=0||
            bytes>(track?665600:24500))throw new SecurityException();
    }
}

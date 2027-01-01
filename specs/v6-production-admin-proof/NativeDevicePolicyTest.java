package ch.zerogen.zerostock;

class NativeDevicePolicyTest {
    public static void main(String[] args) {
        String pkg=ProductionAdminProofPolicy.PACKAGE, cert=ProductionAdminProofPolicy.CERT;
        ProductionNativeDevicePolicy.requireInstalled(pkg,new String[]{cert});
        reject(()->ProductionNativeDevicePolicy.requireInstalled(pkg+".pilot",new String[]{cert}));
        reject(()->ProductionNativeDevicePolicy.requireInstalled(pkg,new String[]{"wrong"}));
        reject(()->ProductionNativeDevicePolicy.requireInstalled(pkg,new String[]{cert,cert}));
        reject(()->ProductionNativeDevicePolicy.requireInstalled(pkg,null));
        String project=ProductionAdminProofPolicy.PROJECT;
        ProductionNativeDevicePolicy.requireMessage("zerostock.track.pilot.v1",project,"user","token","{}",100);
        ProductionNativeDevicePolicy.requireMessage("zerostock.device-approval.v1",project,"user","token","{}",100);
        reject(()->ProductionNativeDevicePolicy.requireMessage("zerostock.admin-owner-proof.v1",project,"user","token","{}",100));
        reject(()->ProductionNativeDevicePolicy.requireMessage("zerostock.track.pilot.v1","zerostock-v6-pilot-sk26","user","token","{}",100));
        reject(()->ProductionNativeDevicePolicy.requireMessage("zerostock.device-approval.v1",project,"user","token","{}",24501));
        reject(()->ProductionNativeDevicePolicy.requireMessage("zerostock.track.pilot.v1",project,"user", "", "{}",100));
        System.out.println("Production native device policy: 2 accepted domains, 8 rejected invalid configurations.");
    }
    static void reject(Runnable r){try{r.run();}catch(SecurityException expected){return;}throw new AssertionError("Incorrectly accepted");}
}
